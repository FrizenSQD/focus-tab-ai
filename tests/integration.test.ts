import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildExtension } from '../scripts/build.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const DIST_DIR = join(ROOT_DIR, 'dist');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  // PNG 8-byte signature
  const expectedSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(buf.subarray(0, 8), expectedSig, `Invalid PNG signature in ${filePath}`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('integration & smoke: build output, compiled ESM modules, and MV3 worker', () => {
  it('builds dist/ cleanly with valid MV3 manifest and exact PNG icon dimensions', () => {
    const result = buildExtension();
    assert.equal(result.manifest.manifest_version, 3);
    assert.equal(result.manifest.background.type, 'module');

    for (const relPath of [
      'manifest.json',
      'popup.html',
      'popup.css',
      'popup.js',
      'background.js',
      'core/classifier.js',
      'core/dedupe.js',
      'core/workspaces.js',
      'core/exporter.js',
      'core/focus.js',
    ]) {
      assert.equal(existsSync(join(DIST_DIR, relPath)), true, `Missing dist/${relPath}`);
    }

    assert.deepEqual(readPngDimensions(join(DIST_DIR, 'icons', 'icon16.png')), {
      width: 16,
      height: 16,
    });
    assert.deepEqual(readPngDimensions(join(DIST_DIR, 'icons', 'icon48.png')), {
      width: 48,
      height: 48,
    });
    assert.deepEqual(readPngDimensions(join(DIST_DIR, 'icons', 'icon128.png')), {
      width: 128,
      height: 128,
    });
  });

  it('executes compiled dist/core/*.js ES modules end-to-end without a bundler', async () => {
    const classifier = await import(pathToFileURL(join(DIST_DIR, 'core', 'classifier.js')).href);
    const dedupe = await import(pathToFileURL(join(DIST_DIR, 'core', 'dedupe.js')).href);
    const workspaces = await import(pathToFileURL(join(DIST_DIR, 'core', 'workspaces.js')).href);
    const exporter = await import(pathToFileURL(join(DIST_DIR, 'core', 'exporter.js')).href);

    const liveTabs = [
      { id: 1, index: 0, title: 'OpenAI Docs', url: 'https://platform.openai.com/docs?utm_source=x' },
      { id: 2, index: 1, title: 'OpenAI Docs Dup', url: 'https://platform.openai.com/docs/' },
      { id: 3, index: 2, title: 'GitHub Repo', url: 'https://github.com/FrizenSQD/focus-tab-ai' },
      { id: 4, index: 3, title: 'MDN Fetch', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API' },
    ];

    const dupReport = dedupe.findDuplicateTabs(liveTabs);
    assert.equal(dupReport.totalDuplicates, 1);

    const remainingTabs = liveTabs.filter((t) => !dupReport.duplicateTabIds.includes(t.id));
    const groups = classifier.groupTabsByCategory(remainingTabs);
    assert.equal(groups.length, 3);

    const ws = workspaces.createWorkspace('Compiled Smoke', remainingTabs, { tags: ['smoke'] });
    const md = exporter.exportWorkspaceToMarkdown(ws);
    assert.match(md, /Workspace: Compiled Smoke/);
    assert.match(md, /## AI & Research \(1\)/);
    assert.match(md, /## Code & Dev \(1\)/);
  });

  it('runs compiled dist/background.js with mocked Chrome MV3 APIs and toggles DNR rules', async () => {
    const store: Record<string, unknown> = {};
    let dynamicRules: Array<{ id: number; condition: { urlFilter?: string } }> = [];
    const alarms = new Map<string, unknown>();
    let badgeText = '';
    let messageHandler:
      | ((msg: unknown, sender: unknown, sendResponse: (res: unknown) => void) => boolean | void)
      | null = null;

    const mockChrome = {
      runtime: {
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
        onMessage: {
          addListener: (
            cb: (msg: unknown, sender: unknown, sendResponse: (res: unknown) => void) => boolean | void,
          ) => {
            messageHandler = cb;
          },
        },
      },
      storage: {
        local: {
          get: async (keys: string[]) => {
            const out: Record<string, unknown> = {};
            for (const k of keys) {
              if (k in store) out[k] = store[k];
            }
            return out;
          },
          set: async (items: Record<string, unknown>) => {
            Object.assign(store, items);
          },
        },
      },
      alarms: {
        create: async (name: string, info: unknown) => {
          alarms.set(name, info);
        },
        clear: async (name: string) => alarms.delete(name),
        onAlarm: { addListener: () => {} },
      },
      declarativeNetRequest: {
        getDynamicRules: async () => [...dynamicRules],
        updateDynamicRules: async (opts: {
          removeRuleIds?: number[];
          addRules?: Array<{ id: number; condition: { urlFilter?: string } }>;
        }) => {
          const removeSet = new Set(opts.removeRuleIds ?? []);
          dynamicRules = dynamicRules.filter((r) => !removeSet.has(r.id));
          if (opts.addRules) dynamicRules.push(...opts.addRules);
        },
      },
      action: {
        setBadgeText: async ({ text }: { text: string }) => {
          badgeText = text;
        },
        setBadgeBackgroundColor: async () => {},
        setTitle: async () => {},
      },
    };

    (globalThis as unknown as { chrome: unknown }).chrome = mockChrome;

    try {
      await import(pathToFileURL(join(DIST_DIR, 'background.js')).href + `?t=${Date.now()}`);
      assert.ok(messageHandler, 'Background service worker did not register onMessage listener');

      const dispatch = (msg: unknown): Promise<{ ok: boolean; data?: Record<string, unknown> }> =>
        new Promise((resolvePromise) => {
          messageHandler!(msg, {}, (res) =>
            resolvePromise(res as { ok: boolean; data?: Record<string, unknown> }),
          );
        });

      const startRes = await dispatch({
        type: 'FOCUS_START',
        payload: {
          durationMinutes: 25,
          label: 'Smoke Sprint',
          blockedDomains: ['youtube.com', 'reddit.com'],
        },
      });

      assert.equal(startRes.ok, true);
      assert.equal(dynamicRules.length, 2);
      assert.equal(badgeText, '25m');
      assert.equal(alarms.size, 2);

      const pauseRes = await dispatch({ type: 'FOCUS_PAUSE' });
      assert.equal(pauseRes.ok, true);
      assert.equal(dynamicRules.length, 0);
      assert.equal(badgeText, 'II');

      const stopRes = await dispatch({ type: 'FOCUS_STOP' });
      assert.equal(stopRes.ok, true);
      assert.equal(dynamicRules.length, 0);
      assert.equal(badgeText, '');
    } finally {
      delete (globalThis as unknown as { chrome?: unknown }).chrome;
    }
  });
});
