import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { generateIcons } from './generate-icons.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const SRC_DIR = join(ROOT_DIR, 'src');
const DIST_DIR = join(ROOT_DIR, 'dist');
const MANIFEST_SRC = join(ROOT_DIR, 'manifest.json');

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function rewriteTsSpecifiersToJs(jsSource) {
  return jsSource
    .replace(/\b(from\s+['"])(\.\.?\/[^'"]+?)\.ts(['"])/g, '$1$2.js$3')
    .replace(/^(\s*import\s+['"])(\.\.?\/[^'"]+?)\.ts(['"])/gm, '$1$2.js$3')
    .replace(/\b(import\s*\(\s*['"])(\.\.?\/[^'"]+?)\.ts(['"]\s*\))/g, '$1$2.js$3');
}

function compileTypeScriptFile(srcPath, distPath) {
  const source = readFileSync(srcPath, 'utf8');
  const stripped = stripTypeScriptTypes(source, { mode: 'strip' });
  const rewritten = rewriteTsSpecifiersToJs(stripped);

  mkdirSync(dirname(distPath), { recursive: true });
  writeFileSync(distPath, rewritten, 'utf8');
}

function validateManifestAssets(distDir) {
  const manifestPath = join(distDir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  const requiredPaths = [];
  if (manifest.background?.service_worker) {
    requiredPaths.push(manifest.background.service_worker);
  }
  if (manifest.action?.default_popup) {
    requiredPaths.push(manifest.action.default_popup);
  }
  if (manifest.icons) {
    requiredPaths.push(...Object.values(manifest.icons));
  }
  if (manifest.action?.default_icon) {
    requiredPaths.push(...Object.values(manifest.action.default_icon));
  }

  for (const relAsset of new Set(requiredPaths)) {
    const fullAsset = join(distDir, relAsset);
    if (!existsSync(fullAsset)) {
      throw new Error(`Manifest references missing asset: ${relAsset}`);
    }
  }

  return manifest;
}

export function buildExtension() {
  const startedAt = Date.now();

  // 1. Clean dist/
  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(DIST_DIR, { recursive: true });

  // 2. Compile src/**/*.ts and copy static UI assets
  const sourceFiles = walkFiles(SRC_DIR);
  const compiledJsFiles = [];
  const copiedAssets = [];

  for (const srcPath of sourceFiles) {
    const relPath = relative(SRC_DIR, srcPath);

    if (relPath.endsWith('.d.ts')) {
      continue;
    }

    if (relPath.endsWith('.ts')) {
      const outRel = relPath.slice(0, -3) + '.js';
      const distPath = join(DIST_DIR, outRel);
      compileTypeScriptFile(srcPath, distPath);
      compiledJsFiles.push(distPath);
      continue;
    }

    const distPath = join(DIST_DIR, relPath);
    mkdirSync(dirname(distPath), { recursive: true });
    copyFileSync(srcPath, distPath);
    copiedAssets.push(distPath);
  }

  // 3. Copy manifest.json
  const manifestDest = join(DIST_DIR, 'manifest.json');
  copyFileSync(MANIFEST_SRC, manifestDest);
  copiedAssets.push(manifestDest);

  // 4. Generate crisp PNG + SVG icons
  const iconsDir = join(DIST_DIR, 'icons');
  const iconFiles = generateIcons(iconsDir);

  // 5. Validate manifest references
  const manifest = validateManifestAssets(DIST_DIR);

  const elapsedMs = Date.now() - startedAt;
  const totalBytes = [...compiledJsFiles, ...copiedAssets, ...iconFiles.map((i) => i.file)]
    .reduce((sum, filePath) => sum + statSync(filePath).size, 0);

  console.log(
    `[focus-tab-ai] Built v${manifest.version} into dist/ in ${elapsedMs}ms ` +
      `(${compiledJsFiles.length} JS modules, ${copiedAssets.length} assets, ${iconFiles.length} icons, ${(totalBytes / 1024).toFixed(1)} KB)`,
  );

  return { compiledJsFiles, copiedAssets, iconFiles, manifest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  buildExtension();
}
