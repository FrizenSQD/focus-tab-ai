import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgbaPixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth: 8
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression method: deflate
  ihdr[11] = 0; // filter method: adaptive
  ihdr[12] = 0; // interlace: none

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgbaPixels.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to a rounded box centered at (cx, cy) with half-extents (hx, hy) and corner radius r
function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const dx = Math.abs(px - cx) - hx + r;
  const dy = Math.abs(py - cy) - hy + r;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function blendOver(dst, r, g, b, a) {
  const alpha = clamp01(a);
  if (alpha <= 0) return dst;
  const inv = 1 - alpha;
  const outA = alpha + dst[3] * inv;
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (r * alpha + dst[0] * dst[3] * inv) / outA,
    (g * alpha + dst[1] * dst[3] * inv) / outA,
    (b * alpha + dst[2] * dst[3] * inv) / outA,
    outA,
  ];
}

function renderIconPixels(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const aa = 1.15 / size; // smooth anti-aliasing band in normalized [0..1] space

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / size;
      const y = (py + 0.5) / size;

      let col = [0, 0, 0, 0];

      // 1. Rounded slate badge background with diagonal gradient
      const bgDist = sdRoundedBox(x, y, 0.5, 0.5, 0.45, 0.45, 0.2);
      const bgAlpha = clamp01(0.5 - bgDist / aa);
      if (bgAlpha > 0) {
        const gradT = clamp01((x + y) * 0.5);
        const r = 11 + gradT * 19; // #0b1120 -> #1e293b
        const g = 17 + gradT * 24;
        const b = 32 + gradT * 27;
        col = blendOver(col, r, g, b, bgAlpha);

        // Subtle top-left cyan glow inside badge
        const glow = clamp01(1 - Math.hypot(x - 0.25, y - 0.2) * 1.45);
        col = blendOver(col, 56, 189, 248, glow * 0.22 * bgAlpha);

        // Outer hairline border
        const borderDist = Math.abs(bgDist + 0.015) - 0.015;
        const borderAlpha = clamp01(0.5 - borderDist / aa) * bgAlpha;
        if (borderAlpha > 0) {
          const br = 56 + gradT * 73; // #38bdf8 -> #818cf8
          const bgC = 189 - gradT * 49;
          const bb = 248;
          col = blendOver(col, br, bgC, bb, borderAlpha * 0.65);
        }
      }

      // 2. Back tab card (sky blue outline)
      const backCardDist = sdRoundedBox(x, y, 0.41, 0.42, 0.24, 0.17, 0.06);
      const backStrokeDist = Math.abs(backCardDist) - 0.036;
      const backStrokeAlpha = clamp01(0.5 - backStrokeDist / aa);
      if (backStrokeAlpha > 0) {
        col = blendOver(col, 56, 189, 248, backStrokeAlpha);
      }

      // 3. Front tab card (deep fill + indigo outline)
      const frontCardDist = sdRoundedBox(x, y, 0.56, 0.61, 0.24, 0.17, 0.06);
      const frontFillAlpha = clamp01(0.5 - frontCardDist / aa);
      if (frontFillAlpha > 0) {
        col = blendOver(col, 15, 23, 42, frontFillAlpha * 0.96);
      }
      const frontStrokeDist = Math.abs(frontCardDist) - 0.036;
      const frontStrokeAlpha = clamp01(0.5 - frontStrokeDist / aa);
      if (frontStrokeAlpha > 0) {
        col = blendOver(col, 129, 140, 248, frontStrokeAlpha);
      }

      // Small content bar inside front card
      const barDist = sdRoundedBox(x, y, 0.56, 0.61, 0.11, 0.024, 0.02);
      const barAlpha = clamp01(0.5 - barDist / aa);
      if (barAlpha > 0) {
        col = blendOver(col, 226, 232, 240, barAlpha * 0.9);
      }

      // 4. Focus indicator dot (top-right, glowing cyan)
      const haloDist = sdCircle(x, y, 0.74, 0.29, 0.12);
      const haloAlpha = clamp01(0.5 - haloDist / (aa * 4.5));
      if (haloAlpha > 0) {
        col = blendOver(col, 56, 189, 248, haloAlpha * 0.35);
      }
      const dotDist = sdCircle(x, y, 0.74, 0.29, 0.078);
      const dotAlpha = clamp01(0.5 - dotDist / aa);
      if (dotAlpha > 0) {
        col = blendOver(col, 56, 189, 248, dotAlpha);
      }

      const offset = (py * size + px) * 4;
      pixels[offset] = Math.round(clamp01(col[0] / 255) * 255);
      pixels[offset + 1] = Math.round(clamp01(col[1] / 255) * 255);
      pixels[offset + 2] = Math.round(clamp01(col[2] / 255) * 255);
      pixels[offset + 3] = Math.round(clamp01(col[3]) * 255);
    }
  }

  return pixels;
}

export function buildSvgIcon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none">
  <defs>
    <linearGradient id="bg" x1="8" y1="8" x2="120" y2="120" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0b1120"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="rim" x1="12" y1="12" x2="116" y2="116" gradientUnits="userSpaceOnUse">
      <stop stop-color="#38bdf8" stop-opacity="0.7"/>
      <stop offset="1" stop-color="#818cf8" stop-opacity="0.7"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="26" fill="url(#bg)" stroke="url(#rim)" stroke-width="3"/>
  <rect x="22" y="32" width="60" height="44" rx="10" stroke="#38bdf8" stroke-width="6"/>
  <rect x="42" y="56" width="60" height="44" rx="10" fill="#0f172a" stroke="#818cf8" stroke-width="6"/>
  <rect x="58" y="75" width="28" height="6" rx="3" fill="#e2e8f0"/>
  <circle cx="95" cy="37" r="10" fill="#38bdf8"/>
</svg>
`;
}

export function generateIcons(outputDir) {
  mkdirSync(outputDir, { recursive: true });
  const sizes = [16, 48, 128];
  const generated = [];

  for (const size of sizes) {
    const pixels = renderIconPixels(size);
    const pngBuffer = encodePngRgba(size, size, pixels);
    const outPath = join(outputDir, `icon${size}.png`);
    writeFileSync(outPath, pngBuffer);
    generated.push({ file: outPath, size: pngBuffer.length });
  }

  const svgPath = join(outputDir, 'icon.svg');
  const svgContent = buildSvgIcon();
  writeFileSync(svgPath, svgContent, 'utf8');
  generated.push({ file: svgPath, size: Buffer.byteLength(svgContent, 'utf8') });

  return generated;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = process.argv[2] || join(process.cwd(), 'dist', 'icons');
  const files = generateIcons(out);
  for (const item of files) {
    console.log(`Generated ${item.file} (${item.size} bytes)`);
  }
}
