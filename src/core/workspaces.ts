import type {
  CustomDomainRule,
  TabItem,
  Workspace,
  WorkspaceDiff,
  WorkspacesBackupEnvelope,
  WorkspaceTab,
} from '../types/models.ts';
import { classifyTab, isInternalBrowserUrl } from './classifier.ts';
import { normalizeUrl } from './dedupe.ts';

export interface CreateWorkspaceOptions {
  description?: string;
  tags?: readonly string[];
  customRules?: readonly CustomDomainRule[];
  dedupeTabs?: boolean;
  excludeInternal?: boolean;
  now?: Date;
  id?: string;
}

export interface UpdateWorkspacePatch {
  name?: string;
  description?: string;
  tags?: readonly string[];
  tabs?: readonly WorkspaceTab[];
  now?: Date;
}

export function normalizeTags(tags: readonly string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of tags) {
    const clean = raw
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-_]/g, '');

    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }

  return result;
}

export function parseTagsInput(input: string): string[] {
  if (!input.trim()) return [];
  return normalizeTags(input.split(/[,\s]+/));
}

export function generateWorkspaceId(now: Date = new Date()): string {
  const stamp = now.getTime().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `ws_${stamp}_${rand}`;
}

export function createWorkspace(
  name: string,
  tabs: readonly TabItem[],
  options: CreateWorkspaceOptions = {},
): Workspace {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Workspace name cannot be empty.');
  }

  const {
    description,
    tags = [],
    customRules = [],
    dedupeTabs = true,
    excludeInternal = true,
    now = new Date(),
    id = generateWorkspaceId(now),
  } = options;

  const seenCanonical = new Set<string>();
  const workspaceTabs: WorkspaceTab[] = [];

  for (const tab of tabs) {
    const rawUrl = (tab.url || '').trim();
    if (!rawUrl) continue;
    if (excludeInternal && isInternalBrowserUrl(rawUrl)) continue;

    if (dedupeTabs) {
      const key = normalizeUrl(rawUrl).normalizedUrl || rawUrl;
      if (seenCanonical.has(key)) continue;
      seenCanonical.add(key);
    }

    const classification = classifyTab(tab, customRules);
    workspaceTabs.push({
      title: (tab.title || rawUrl).trim(),
      url: rawUrl,
      pinned: Boolean(tab.pinned),
      category: classification.category,
    });
  }

  const isoNow = now.toISOString();
  const workspace: Workspace = {
    id,
    name: trimmedName,
    tags: normalizeTags(tags),
    createdAt: isoNow,
    updatedAt: isoNow,
    tabs: workspaceTabs,
  };

  if (description && description.trim()) {
    workspace.description = description.trim();
  }

  return workspace;
}

export function updateWorkspace(
  workspace: Workspace,
  patch: UpdateWorkspacePatch,
): Workspace {
  const nextName = patch.name !== undefined ? patch.name.trim() : workspace.name;
  if (!nextName) {
    throw new Error('Workspace name cannot be empty.');
  }

  const now = patch.now ?? new Date();
  const updated: Workspace = {
    ...workspace,
    name: nextName,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : [...workspace.tags],
    tabs: patch.tabs !== undefined ? patch.tabs.map((t) => ({ ...t })) : workspace.tabs.map((t) => ({ ...t })),
    updatedAt: now.toISOString(),
  };

  if (patch.description !== undefined) {
    const cleanDesc = patch.description.trim();
    if (cleanDesc) {
      updated.description = cleanDesc;
    } else {
      delete updated.description;
    }
  }

  return updated;
}

export function upsertWorkspace(
  workspaces: readonly Workspace[],
  workspace: Workspace,
): Workspace[] {
  const index = workspaces.findIndex((item) => item.id === workspace.id);
  if (index === -1) {
    return [workspace, ...workspaces];
  }
  const copy = [...workspaces];
  copy[index] = workspace;
  return copy;
}

export function deleteWorkspace(
  workspaces: readonly Workspace[],
  workspaceId: string,
): Workspace[] {
  return workspaces.filter((item) => item.id !== workspaceId);
}

/**
 * Compares a saved workspace against the current live browser tabs using
 * canonical URL normalization:
 * - `added`: tabs open right now that are not saved in the workspace.
 * - `removed`: tabs saved in the workspace that are not currently open.
 * - `unchanged`: saved tabs that are still open right now.
 */
export function diffWorkspace(
  workspace: Workspace,
  liveTabs: readonly TabItem[],
  excludeInternal = true,
): WorkspaceDiff {
  const savedByKey = new Map<string, WorkspaceTab>();
  for (const tab of workspace.tabs) {
    const key = normalizeUrl(tab.url).normalizedUrl || tab.url;
    if (!savedByKey.has(key)) {
      savedByKey.set(key, tab);
    }
  }

  const liveByKey = new Map<string, WorkspaceTab>();
  for (const tab of liveTabs) {
    const rawUrl = (tab.url || '').trim();
    if (!rawUrl) continue;
    if (excludeInternal && isInternalBrowserUrl(rawUrl)) continue;
    const key = normalizeUrl(rawUrl).normalizedUrl || rawUrl;
    if (!liveByKey.has(key)) {
      liveByKey.set(key, {
        title: (tab.title || rawUrl).trim(),
        url: rawUrl,
        pinned: Boolean(tab.pinned),
      });
    }
  }

  const unchanged: WorkspaceTab[] = [];
  const removed: WorkspaceTab[] = [];
  const added: WorkspaceTab[] = [];

  for (const [key, savedTab] of savedByKey.entries()) {
    if (liveByKey.has(key)) {
      unchanged.push(savedTab);
    } else {
      removed.push(savedTab);
    }
  }

  for (const [key, liveTab] of liveByKey.entries()) {
    if (!savedByKey.has(key)) {
      added.push(liveTab);
    }
  }

  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    added,
    removed,
    unchanged,
  };
}

export function searchWorkspaces(
  workspaces: readonly Workspace[],
  query: string,
  tagFilter?: string,
): Workspace[] {
  const normalizedTag = tagFilter ? normalizeTags([tagFilter])[0] : undefined;
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const scored: Array<{ workspace: Workspace; score: number }> = [];

  for (const workspace of workspaces) {
    if (normalizedTag && !workspace.tags.includes(normalizedTag)) {
      continue;
    }

    if (terms.length === 0) {
      scored.push({ workspace, score: 1 });
      continue;
    }

    const nameLower = workspace.name.toLowerCase();
    const descLower = (workspace.description || '').toLowerCase();
    const tagsJoined = workspace.tags.join(' ');
    const tabsCorpus = workspace.tabs
      .map((t) => `${t.title} ${t.url}`.toLowerCase())
      .join(' ');

    let matchedAll = true;
    let score = 0;

    for (const term of terms) {
      let termScore = 0;
      if (nameLower.includes(term)) termScore += 5;
      if (tagsJoined.includes(term)) termScore += 4;
      if (descLower.includes(term)) termScore += 2;
      if (tabsCorpus.includes(term)) termScore += 1;

      if (termScore === 0) {
        matchedAll = false;
        break;
      }
      score += termScore;
    }

    if (matchedAll) {
      scored.push({ workspace, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.workspace.updatedAt.localeCompare(a.workspace.updatedAt);
  });

  return scored.map((entry) => entry.workspace);
}

export function serializeWorkspacesBackup(
  workspaces: readonly Workspace[],
  now: Date = new Date(),
): string {
  const envelope: WorkspacesBackupEnvelope = {
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    workspaces: workspaces.map((ws) => ({
      ...ws,
      tags: [...ws.tags],
      tabs: ws.tabs.map((tab) => ({ ...tab })),
    })),
  };
  return JSON.stringify(envelope, null, 2);
}

function isValidWorkspaceTab(value: unknown): value is WorkspaceTab {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.title === 'string' && typeof record.url === 'string' && record.url.trim().length > 0;
}

function isValidWorkspace(value: unknown): value is Workspace {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.trim().length > 0 &&
    typeof record.name === 'string' &&
    record.name.trim().length > 0 &&
    Array.isArray(record.tags) &&
    record.tags.every((tag) => typeof tag === 'string') &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string' &&
    Array.isArray(record.tabs) &&
    record.tabs.every(isValidWorkspaceTab)
  );
}

export function parseWorkspacesBackup(jsonText: string): Workspace[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON workspace backup.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Workspace backup must be a JSON object.');
  }

  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== 1 || !Array.isArray(record.workspaces)) {
    throw new Error('Unsupported workspace backup format (expected schemaVersion: 1).');
  }

  const valid: Workspace[] = [];
  for (const item of record.workspaces) {
    if (!isValidWorkspace(item)) {
      throw new Error('Workspace backup contains malformed workspace entries.');
    }
    valid.push({
      ...item,
      tags: normalizeTags(item.tags),
      tabs: item.tabs.map((tab) => ({
        title: tab.title,
        url: tab.url,
        pinned: Boolean(tab.pinned),
        ...(tab.category ? { category: tab.category } : {}),
      })),
    });
  }

  return valid;
}
