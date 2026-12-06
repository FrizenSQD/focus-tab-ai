import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorkspace,
  deleteWorkspace,
  diffWorkspace,
  parseTagsInput,
  parseWorkspacesBackup,
  searchWorkspaces,
  serializeWorkspacesBackup,
  updateWorkspace,
  upsertWorkspace,
} from '../src/core/workspaces.ts';
import type { TabItem } from '../src/types/models.ts';

const SAMPLE_TABS: TabItem[] = [
  { id: 1, title: 'Claude', url: 'https://claude.ai/chat/1', pinned: true },
  { id: 2, title: 'GitHub', url: 'https://github.com/FrizenSQD/focus-tab-ai' },
  { id: 3, title: 'GitHub Dup', url: 'https://github.com/FrizenSQD/focus-tab-ai/?utm_source=x' },
  { id: 4, title: 'Settings', url: 'chrome://settings' },
];

describe('workspaces: CRUD, diffing, search, and backup serialization', () => {
  it('creates a workspace with deduplicated web tabs, auto-categories, and normalized tags', () => {
    const fixedDate = new Date('2026-04-10T12:00:00.000Z');
    const ws = createWorkspace('  Sprint Alpha  ', SAMPLE_TABS, {
      tags: parseTagsInput('#AI, Backend Dev, ai, #sprint'),
      now: fixedDate,
      id: 'ws_test_1',
    });

    assert.equal(ws.id, 'ws_test_1');
    assert.equal(ws.name, 'Sprint Alpha');
    assert.deepEqual(ws.tags, ['ai', 'backend', 'dev', 'sprint']);
    assert.equal(ws.tabs.length, 2); // chrome:// excluded, duplicate GitHub collapsed
    assert.equal(ws.tabs[0]!.category, 'ai-research');
    assert.equal(ws.tabs[0]!.pinned, true);
    assert.equal(ws.tabs[1]!.category, 'code-dev');
    assert.equal(ws.createdAt, '2026-04-10T12:00:00.000Z');
  });

  it('supports immutable updates, upserts, deletion, and rejects empty names', () => {
    assert.throws(() => createWorkspace('   ', SAMPLE_TABS), /cannot be empty/i);

    const ws = createWorkspace('Initial', SAMPLE_TABS, { id: 'ws_1' });
    const updated = updateWorkspace(ws, {
      name: 'Renamed Sprint',
      tags: ['focus', 'release'],
      now: new Date('2026-04-11T08:00:00.000Z'),
    });

    assert.equal(ws.name, 'Initial');
    assert.equal(updated.name, 'Renamed Sprint');
    assert.deepEqual(updated.tags, ['focus', 'release']);

    const list = upsertWorkspace([ws], updated);
    assert.equal(list.length, 1);
    assert.equal(list[0]!.name, 'Renamed Sprint');

    const afterDelete = deleteWorkspace(list, 'ws_1');
    assert.equal(afterDelete.length, 0);
  });

  it('diffs a saved workspace against live browser tabs using canonical URLs', () => {
    const ws = createWorkspace('Research', [
      { title: 'ArXiv', url: 'https://arxiv.org/abs/2501.00001' },
      { title: 'MDN', url: 'https://developer.mozilla.org/en-US/docs/Web' },
    ]);

    const liveTabs: TabItem[] = [
      // Same as saved ArXiv despite tracking param and trailing slash
      { title: 'ArXiv', url: 'https://www.arxiv.org/abs/2501.00001/?utm_source=twitter' },
      // Brand new tab
      { title: 'Stripe Docs', url: 'https://docs.stripe.com/api' },
      // Internal tab should be ignored
      { title: 'New Tab', url: 'chrome://newtab' },
    ];

    const diff = diffWorkspace(ws, liveTabs);
    assert.equal(diff.unchanged.length, 1);
    assert.equal(diff.removed.length, 1);
    assert.equal(diff.added.length, 1);
    assert.equal(diff.removed[0]!.title, 'MDN');
    assert.equal(diff.added[0]!.title, 'Stripe Docs');
  });

  it('searches workspaces across names, tags, and tab contents with tag filtering', () => {
    const wsA = createWorkspace(
      'AI Architecture',
      [{ title: 'MCP Specification', url: 'https://spec.modelcontextprotocol.io' }],
      { tags: ['ai', 'mcp'], id: 'ws_a', now: new Date('2026-04-01T00:00:00Z') },
    );
    const wsB = createWorkspace(
      'Tax Filing 2026',
      [{ title: 'IRS Forms', url: 'https://irs.gov/forms' }],
      { tags: ['finance'], id: 'ws_b', now: new Date('2026-04-02T00:00:00Z') },
    );

    const byTabContent = searchWorkspaces([wsA, wsB], 'modelcontextprotocol');
    assert.deepEqual(byTabContent.map((w) => w.id), ['ws_a']);

    const byTag = searchWorkspaces([wsA, wsB], '', 'finance');
    assert.deepEqual(byTag.map((w) => w.id), ['ws_b']);

    const noMatch = searchWorkspaces([wsA, wsB], 'nonexistent-keyword');
    assert.equal(noMatch.length, 0);
  });

  it('round-trips JSON workspace backups and rejects malformed payloads', () => {
    const ws = createWorkspace('Backup Target', SAMPLE_TABS, { tags: ['ops'], id: 'ws_bk' });
    const json = serializeWorkspacesBackup([ws], new Date('2026-04-12T10:00:00Z'));
    const restored = parseWorkspacesBackup(json);

    assert.equal(restored.length, 1);
    assert.equal(restored[0]!.id, 'ws_bk');
    assert.equal(restored[0]!.tabs.length, 2);

    assert.throws(() => parseWorkspacesBackup('{invalid json'), /Invalid JSON/i);
    assert.throws(
      () => parseWorkspacesBackup(JSON.stringify({ schemaVersion: 99, workspaces: [] })),
      /Unsupported workspace backup format/i,
    );
  });
});
