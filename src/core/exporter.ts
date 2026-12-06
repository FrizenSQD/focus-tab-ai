import type {
  MarkdownExportOptions,
  TabItem,
  UrlExportOptions,
  Workspace,
} from '../types/models.ts';
import {
  classifyTabs,
  extractHostname,
  groupTabsByCategory,
  isInternalBrowserUrl,
} from './classifier.ts';
import { cleanTrackingUrl, normalizeUrl } from './dedupe.ts';

function escapeMarkdownText(text: string): string {
  return text
    .replace(/\r?\n/g, ' ')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\|/g, '\\|')
    .trim();
}

function escapeYamlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function formatTabLine(tab: TabItem, includeCheckboxes: boolean): string {
  const safeTitle = escapeMarkdownText(tab.title || tab.url || 'Untitled Tab');
  const host = extractHostname(tab.url);
  const prefix = includeCheckboxes ? '- [ ]' : '-';
  const domainBadge = host ? ` — \`${host}\`` : '';
  return `${prefix} [${safeTitle}](${tab.url})${domainBadge}`;
}

export function exportToMarkdown(
  tabs: readonly TabItem[],
  options: MarkdownExportOptions = {},
): string {
  const {
    title = 'FocusTab AI Tab Export',
    source = 'FocusTab AI',
    tags = ['tabs', 'focus-tab-ai'],
    includeFrontmatter = true,
    groupByCategory = true,
    includeCheckboxes = false,
    includeDomainSummary = false,
    customRules = [],
    generatedAt = new Date().toISOString(),
  } = options;

  const filteredTabs = tabs.filter(
    (tab) => Boolean((tab.url || '').trim()) && !isInternalBrowserUrl(tab.url),
  );
  const groups = groupTabsByCategory(filteredTabs, customRules, { skipInternal: true });
  const categoryLabels = groups.map((group) => group.label);

  const lines: string[] = [];

  if (includeFrontmatter) {
    lines.push('---');
    lines.push(`title: ${escapeYamlString(title)}`);
    lines.push(`created: ${generatedAt}`);
    lines.push(`source: ${escapeYamlString(source)}`);
    lines.push(`tab_count: ${filteredTabs.length}`);
    if (categoryLabels.length > 0) {
      lines.push('categories:');
      for (const label of categoryLabels) {
        lines.push(`  - ${escapeYamlString(label)}`);
      }
    }
    if (tags.length > 0) {
      lines.push('tags:');
      for (const tag of tags) {
        const cleanTag = tag.trim().replace(/^#+/, '');
        if (cleanTag) {
          lines.push(`  - ${cleanTag}`);
        }
      }
    }
    lines.push('---');
    lines.push('');
  }

  lines.push(`# ${title}`);
  lines.push('');
  lines.push(
    `> Exported ${filteredTabs.length} tab${filteredTabs.length === 1 ? '' : 's'} on ${generatedAt.slice(0, 10)} via FocusTab AI (100% local).`,
  );
  lines.push('');

  if (filteredTabs.length === 0) {
    lines.push('_No web tabs to export._');
    return lines.join('\n') + '\n';
  }

  if (groupByCategory) {
    for (const group of groups) {
      lines.push(`## ${group.label} (${group.tabs.length})`);
      lines.push('');
      for (const item of group.tabs) {
        lines.push(formatTabLine(item.tab, includeCheckboxes));
      }
      lines.push('');
    }
  } else {
    lines.push(`## Tabs (${filteredTabs.length})`);
    lines.push('');
    for (const tab of filteredTabs) {
      lines.push(formatTabLine(tab, includeCheckboxes));
    }
    lines.push('');
  }

  if (includeDomainSummary) {
    const counts = new Map<string, number>();
    for (const tab of filteredTabs) {
      const host = extractHostname(tab.url) || 'unknown';
      counts.set(host, (counts.get(host) ?? 0) + 1);
    }
    const topDomains = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    lines.push('## Top Domains');
    lines.push('');
    lines.push('| Domain | Tabs |');
    lines.push('| --- | ---: |');
    for (const [host, count] of topDomains) {
      lines.push(`| \`${host}\` | ${count} |`);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function exportWorkspaceToMarkdown(
  workspace: Workspace,
  options: Omit<MarkdownExportOptions, 'title' | 'tags'> = {},
): string {
  const tags = workspace.tags.length > 0 ? workspace.tags : ['workspace', 'focus-tab-ai'];
  return exportToMarkdown(workspace.tabs, {
    ...options,
    title: `Workspace: ${workspace.name}`,
    tags,
    source: `FocusTab AI Workspace (${workspace.id})`,
  });
}

export interface JsonExportMetadata {
  title?: string;
  workspaceId?: string;
  exportedAt?: string;
}

export function exportToJson(
  tabs: readonly TabItem[],
  metadata: JsonExportMetadata = {},
): string {
  const exportedAt = metadata.exportedAt ?? new Date().toISOString();
  const filteredTabs = tabs.filter(
    (tab) => Boolean((tab.url || '').trim()) && !isInternalBrowserUrl(tab.url),
  );
  const classified = classifyTabs(filteredTabs);

  const categoryCounts: Record<string, number> = {};
  for (const item of classified) {
    categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
  }

  const payload = {
    schemaVersion: 1,
    generator: 'focus-tab-ai',
    title: metadata.title ?? 'FocusTab AI Backup',
    ...(metadata.workspaceId ? { workspaceId: metadata.workspaceId } : {}),
    exportedAt,
    tabCount: classified.length,
    categories: categoryCounts,
    tabs: classified.map((item) => ({
      title: item.tab.title || item.tab.url,
      url: item.tab.url,
      category: item.category,
      pinned: Boolean(item.tab.pinned),
    })),
  };

  return JSON.stringify(payload, null, 2) + '\n';
}

export function exportToUrlList(
  tabs: readonly TabItem[],
  options: UrlExportOptions = {},
): string {
  const { dedupe = true, cleanTracking = true } = options;
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const tab of tabs) {
    const rawUrl = (tab.url || '').trim();
    if (!rawUrl || isInternalBrowserUrl(rawUrl)) continue;

    const outputUrl = cleanTracking ? cleanTrackingUrl(rawUrl).normalizedUrl : rawUrl;
    const dedupeKey = dedupe ? normalizeUrl(outputUrl).normalizedUrl : outputUrl;

    if (dedupe && seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    urls.push(outputUrl);
  }

  return urls.join('\n') + (urls.length > 0 ? '\n' : '');
}
