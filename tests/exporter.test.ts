import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  exportToJson,
  exportToMarkdown,
  exportToUrlList,
  exportWorkspaceToMarkdown,
} from '../src/core/exporter.ts';
import { createWorkspace } from '../src/core/workspaces.ts';
import type { TabItem } from '../src/types/models.ts';

const EXPORT_TABS: TabItem[] = [
  { title: 'Claude [Opus] Notes | 2026', url: 'https://claude.ai/chat/1' },
  { title: 'TypeScript Handbook', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript' },
  { title: 'Repo PR #42', url: 'https://github.com/FrizenSQD/focus-tab-ai/pull/42?utm_source=email' },
  { title: 'Repo PR #42 Dup', url: 'https://github.com/FrizenSQD/focus-tab-ai/pull/42' },
  { title: 'Chrome Settings', url: 'chrome://settings' },
];

describe('exporter: Obsidian/Notion Markdown, JSON backup, and plain URL export', () => {
  it('exports Obsidian-ready Markdown with YAML frontmatter, categories, and safe escaping', () => {
    const md = exportToMarkdown(EXPORT_TABS, {
      title: 'Weekly Research',
      tags: ['research', 'obsidian'],
      includeFrontmatter: true,
      groupByCategory: true,
      generatedAt: '2026-04-15T09:30:00.000Z',
    });

    assert.match(md, /^---\n/);
    assert.match(md, /title: "Weekly Research"/);
    assert.match(md, /tab_count: 4/); // chrome:// filtered out
    assert.match(md, /## AI & Research \(1\)/);
    assert.match(md, /## Code & Dev \(2\)/);
    assert.match(md, /## Docs & Reading \(1\)/);
    // Brackets & pipe escaped so Obsidian/Notion links stay intact
    assert.match(md, /\[Claude \\\[Opus\\\] Notes \\\| 2026\]\(https:\/\/claude\.ai\/chat\/1\)/);
  });

  it('supports task checkboxes and top-domains summary table in Markdown export', () => {
    const md = exportToMarkdown(EXPORT_TABS, {
      includeFrontmatter: false,
      groupByCategory: false,
      includeCheckboxes: true,
      includeDomainSummary: true,
    });

    assert.equal(md.startsWith('---'), false);
    assert.match(md, /- \[ \] \[TypeScript Handbook\]/);
    assert.match(md, /## Top Domains/);
    assert.match(md, /\| `github\.com` \| 2 \|/);
  });

  it('exports a saved Workspace directly to Markdown with workspace metadata', () => {
    const ws = createWorkspace('Design Sprint', EXPORT_TABS, {
      tags: ['design', 'q2'],
      id: 'ws_design',
    });
    const md = exportWorkspaceToMarkdown(ws, { generatedAt: '2026-04-15T10:00:00.000Z' });
    assert.match(md, /title: "Workspace: Design Sprint"/);
    assert.match(md, /source: "FocusTab AI Workspace \(ws_design\)"/);
    assert.match(md, /  - design/);
  });

  it('exports structured JSON backup with category breakdown', () => {
    const raw = exportToJson(EXPORT_TABS, {
      title: 'Snapshot JSON',
      exportedAt: '2026-04-15T11:00:00.000Z',
    });
    const parsed = JSON.parse(raw) as {
      schemaVersion: number;
      tabCount: number;
      categories: Record<string, number>;
      tabs: Array<{ url: string; category: string }>;
    };

    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.tabCount, 4);
    assert.equal(parsed.categories['code-dev'], 2);
    assert.equal(parsed.categories['ai-research'], 1);
    assert.equal(parsed.tabs.length, 4);
  });

  it('exports deduplicated, tracker-cleaned plain URL list', () => {
    const output = exportToUrlList(EXPORT_TABS, { dedupe: true, cleanTracking: true });
    const lines = output.trim().split('\n');

    assert.equal(lines.length, 3);
    assert.ok(lines.includes('https://github.com/FrizenSQD/focus-tab-ai/pull/42'));
    assert.equal(
      lines.some((line) => line.includes('utm_source')),
      false,
    );
  });
});
