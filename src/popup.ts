import type {
  CategoryId,
  CustomDomainRule,
  ExportFormat,
  FocusSessionState,
  FocusStats,
  FocusSyncPayload,
  RuntimeMessage,
  RuntimeResponse,
  TabItem,
  UserSettings,
  Workspace,
} from './types/models.ts';
import {
  CATEGORIES,
  CATEGORY_MAP,
  extractHostname,
  groupTabsByCategory,
  isInternalBrowserUrl,
} from './core/classifier.ts';
import { cleanTrackingUrl, findDuplicateTabs } from './core/dedupe.ts';
import {
  createWorkspace,
  deleteWorkspace,
  diffWorkspace,
  parseTagsInput,
  searchWorkspaces,
  upsertWorkspace,
} from './core/workspaces.ts';
import {
  exportToJson,
  exportToMarkdown,
  exportToUrlList,
  exportWorkspaceToMarkdown,
} from './core/exporter.ts';
import {
  clampFocusMinutes,
  formatCountdown,
  getRemainingMs,
  normalizeDomainPattern,
} from './core/focus.ts';
import {
  loadStorageState,
  saveCustomRules,
  saveSettings,
  saveWorkspaces,
} from './chrome/storage.ts';

const RING_CIRCUMFERENCE = 2 * Math.PI * 62;

interface PopupRuntimeState {
  liveTabs: TabItem[];
  workspaces: Workspace[];
  customRules: CustomDomainRule[];
  focusState: FocusSessionState | null;
  focusStats: FocusStats | null;
  blockedDomains: string[];
  settings: UserSettings;
  selectedFocusMinutes: number;
  expandedCategories: Set<CategoryId>;
  activeDiffWorkspaceId: string | null;
}

const state: PopupRuntimeState = {
  liveTabs: [],
  workspaces: [],
  customRules: [],
  focusState: null,
  focusStats: null,
  blockedDomains: [],
  settings: {
    skipPinnedWhenGrouping: true,
    defaultFocusMinutes: 25,
    includeFrontmatterByDefault: true,
    includeCheckboxesByDefault: false,
  },
  selectedFocusMinutes: 25,
  expandedCategories: new Set<CategoryId>(['ai-research', 'code-dev']),
  activeDiffWorkspaceId: null,
};

let toastTimer: number | null = null;
let countdownTimer: number | null = null;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message: string): void {
  const toast = byId<HTMLDivElement>('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');

  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toast.classList.add('hidden');
  }, 2600);
}

async function sendFocusMessage(
  message: RuntimeMessage,
): Promise<FocusSyncPayload | null> {
  try {
    const response = await chrome.runtime.sendMessage<
      RuntimeMessage,
      RuntimeResponse<FocusSyncPayload>
    >(message);
    if (!response?.ok || !response.data) {
      if (response?.error) showToast(`Focus error: ${response.error}`);
      return null;
    }
    state.focusState = response.data.focusState;
    state.focusStats = response.data.focusStats;
    state.blockedDomains = response.data.blockedDomains;
    return response.data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`Background worker unavailable: ${msg}`);
    return null;
  }
}

async function queryCurrentWindowTabs(): Promise<TabItem[]> {
  const rawTabs = await chrome.tabs.query({ currentWindow: true });
  return rawTabs.map((tab) => ({
    id: tab.id,
    windowId: tab.windowId,
    title: tab.title || tab.url || 'Untitled',
    url: tab.url || tab.pendingUrl || '',
    favIconUrl: tab.favIconUrl,
    pinned: tab.pinned,
    active: tab.active,
    groupId: tab.groupId,
    index: tab.index,
  }));
}

async function refreshLiveTabs(): Promise<void> {
  state.liveTabs = await queryCurrentWindowTabs();
  renderHeader();
  renderSmartGroupPanel();
  renderWorkspacesPanel();
  renderExportAndCleanPanel();
}

function renderHeader(): void {
  const countPill = byId<HTMLSpanElement>('header-tab-count');
  countPill.textContent = `${state.liveTabs.length} tab${state.liveTabs.length === 1 ? '' : 's'}`;

  const focusPill = byId<HTMLSpanElement>('header-focus-pill');
  const focusTime = byId<HTMLSpanElement>('header-focus-time');

  if (state.focusState && state.focusState.status === 'running') {
    const remaining = getRemainingMs(state.focusState);
    focusTime.textContent = formatCountdown(remaining);
    focusPill.classList.remove('hidden');
  } else {
    focusPill.classList.add('hidden');
  }
}

/* ===========================
 * TAB 1: SMART GROUP
 * =========================== */
function populateCategorySelect(): void {
  const select = byId<HTMLSelectElement>('custom-rule-category');
  select.innerHTML = '';
  for (const cat of CATEGORIES) {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.label;
    select.appendChild(opt);
  }
}

function renderSmartGroupPanel(): void {
  const plans = groupTabsByCategory(state.liveTabs, state.customRules, {
    skipPinned: state.settings.skipPinnedWhenGrouping,
    skipInternal: true,
  });

  const badge = byId<HTMLSpanElement>('group-summary-badge');
  const totalGrouped = plans.reduce((acc, p) => acc + p.tabs.length, 0);
  badge.textContent = `${plans.length} group${plans.length === 1 ? '' : 's'} · ${totalGrouped} tabs`;

  const container = byId<HTMLDivElement>('category-preview-list');
  container.innerHTML = '';

  if (plans.length === 0) {
    container.innerHTML = `<div class="empty-state">No groupable web tabs in this window.</div>`;
  } else {
    for (const plan of plans) {
      const isExpanded = state.expandedCategories.has(plan.category);
      const card = document.createElement('div');
      card.className = 'group-item';

      const rowsHtml = plan.tabs
        .map((item) => {
          const host = extractHostname(item.tab.url) || 'page';
          return `
            <div class="tab-mini-row" title="${escapeHtml(item.reason)}">
              <span class="tab-mini-title">${escapeHtml(item.tab.title)}</span>
              <span class="tab-mini-host">${escapeHtml(host)}</span>
            </div>
          `;
        })
        .join('');

      card.innerHTML = `
        <div class="group-header" data-category="${plan.category}">
          <div class="group-title-wrap">
            <span class="cat-dot" style="background:${plan.accentHex}"></span>
            <span class="group-name">${escapeHtml(plan.label)}</span>
          </div>
          <span class="pill pill-muted">${plan.tabs.length}</span>
        </div>
        <div class="group-tabs ${isExpanded ? '' : 'collapsed'}">${rowsHtml}</div>
      `;

      const headerEl = card.querySelector('.group-header');
      headerEl?.addEventListener('click', () => {
        if (state.expandedCategories.has(plan.category)) {
          state.expandedCategories.delete(plan.category);
        } else {
          state.expandedCategories.add(plan.category);
        }
        renderSmartGroupPanel();
      });

      container.appendChild(card);
    }
  }

  renderCustomRulesList();
}

function renderCustomRulesList(): void {
  const list = byId<HTMLDivElement>('custom-rules-list');
  list.innerHTML = '';

  if (state.customRules.length === 0) {
    list.innerHTML = `<span class="meta-label">No custom rules yet.</span>`;
    return;
  }

  for (const rule of state.customRules) {
    const def = CATEGORY_MAP[rule.category];
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `
      <span class="cat-dot" style="background:${def.accentHex}"></span>
      <span>${escapeHtml(rule.pattern)} → ${escapeHtml(def.shortLabel)}</span>
      <button type="button" class="chip-remove" aria-label="Remove rule">&times;</button>
    `;

    chip.querySelector('.chip-remove')?.addEventListener('click', async () => {
      state.customRules = state.customRules.filter((r) => r.pattern !== rule.pattern);
      await saveCustomRules(state.customRules);
      renderSmartGroupPanel();
      renderExportAndCleanPanel();
      showToast(`Removed rule "${rule.pattern}"`);
    });

    list.appendChild(chip);
  }
}

async function handleAutoGroupWindow(): Promise<void> {
  const plans = groupTabsByCategory(state.liveTabs, state.customRules, {
    skipPinned: state.settings.skipPinnedWhenGrouping,
    skipInternal: true,
  });

  if (plans.length === 0) {
    showToast('No web tabs available to group.');
    return;
  }

  let groupedTabsCount = 0;
  let createdGroups = 0;

  for (const plan of plans) {
    const tabIds = plan.tabs
      .map((item) => item.tab.id)
      .filter((id): id is number => typeof id === 'number');
    if (tabIds.length === 0) continue;

    try {
      const groupId = await chrome.tabs.group({ tabIds });
      await chrome.tabGroups.update(groupId, {
        title: plan.label,
        color: plan.color,
      });
      groupedTabsCount += tabIds.length;
      createdGroups += 1;
    } catch {
      // Ignore transient tab-lock errors during rapid window edits
    }
  }

  await refreshLiveTabs();
  showToast(`Grouped ${groupedTabsCount} tabs into ${createdGroups} groups`);
}

async function handleUngroupAll(): Promise<void> {
  const groupedIds = state.liveTabs
    .filter((tab) => typeof tab.id === 'number' && typeof tab.groupId === 'number' && tab.groupId >= 0)
    .map((tab) => tab.id!);

  if (groupedIds.length === 0) {
    showToast('No grouped tabs in this window.');
    return;
  }

  await chrome.tabs.ungroup(groupedIds);
  await refreshLiveTabs();
  showToast(`Ungrouped ${groupedIds.length} tabs`);
}

/* ===========================
 * TAB 2: WORKSPACES
 * =========================== */
function formatRelativeDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso.slice(0, 10);
  const diffMin = Math.floor((Date.now() - parsed) / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return iso.slice(0, 10);
}

function renderWorkspacesPanel(): void {
  const webTabCount = state.liveTabs.filter((t) => !isInternalBrowserUrl(t.url)).length;
  byId<HTMLSpanElement>('ws-live-count').textContent = `${webTabCount} web tab${webTabCount === 1 ? '' : 's'}`;

  const query = byId<HTMLInputElement>('ws-search-input').value;
  const filtered = searchWorkspaces(state.workspaces, query);

  renderWorkspaceDiffBanner();

  const list = byId<HTMLDivElement>('workspaces-list');
  list.innerHTML = '';

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state">${
      state.workspaces.length === 0
        ? 'No saved workspaces yet. Snapshot this window above.'
        : 'No workspaces matched your search.'
    }</div>`;
    return;
  }

  for (const ws of filtered) {
    const card = document.createElement('div');
    card.className = 'ws-card';

    const tagsHtml = ws.tags
      .map((tag) => `<span class="chip chip-tag">#${escapeHtml(tag)}</span>`)
      .join('');

    card.innerHTML = `
      <div class="ws-top">
        <div>
          <div class="ws-name">${escapeHtml(ws.name)}</div>
          <div class="ws-meta">${ws.tabs.length} tabs · ${escapeHtml(formatRelativeDate(ws.updatedAt))}</div>
        </div>
      </div>
      ${tagsHtml ? `<div class="chip-list" style="margin-top:0">${tagsHtml}</div>` : ''}
      <div class="ws-actions">
        <button type="button" class="btn btn-secondary btn-xs" data-action="restore">Restore</button>
        <button type="button" class="btn btn-ghost btn-xs" data-action="diff">Diff</button>
        <button type="button" class="btn btn-ghost btn-xs" data-action="export">Copy MD</button>
        <button type="button" class="btn btn-danger btn-xs" data-action="delete">Delete</button>
      </div>
    `;

    card.querySelector('[data-action="restore"]')?.addEventListener('click', async () => {
      let opened = 0;
      for (const tab of ws.tabs) {
        await chrome.tabs.create({
          url: tab.url,
          active: false,
          pinned: Boolean(tab.pinned),
        });
        opened += 1;
      }
      await refreshLiveTabs();
      showToast(`Restored ${opened} tabs from "${ws.name}"`);
    });

    card.querySelector('[data-action="diff"]')?.addEventListener('click', () => {
      state.activeDiffWorkspaceId =
        state.activeDiffWorkspaceId === ws.id ? null : ws.id;
      renderWorkspaceDiffBanner();
    });

    card.querySelector('[data-action="export"]')?.addEventListener('click', async () => {
      const md = exportWorkspaceToMarkdown(ws, {
        includeFrontmatter: true,
        groupByCategory: true,
        customRules: state.customRules,
      });
      await copyText(md, `Copied "${ws.name}" Markdown to clipboard`);
    });

    card.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
      state.workspaces = deleteWorkspace(state.workspaces, ws.id);
      if (state.activeDiffWorkspaceId === ws.id) {
        state.activeDiffWorkspaceId = null;
      }
      await saveWorkspaces(state.workspaces);
      renderWorkspacesPanel();
      showToast(`Deleted workspace "${ws.name}"`);
    });

    list.appendChild(card);
  }
}

function renderWorkspaceDiffBanner(): void {
  const banner = byId<HTMLDivElement>('workspace-diff-banner');
  if (!state.activeDiffWorkspaceId) {
    banner.classList.add('hidden');
    return;
  }

  const ws = state.workspaces.find((item) => item.id === state.activeDiffWorkspaceId);
  if (!ws) {
    banner.classList.add('hidden');
    return;
  }

  const diff = diffWorkspace(ws, state.liveTabs);
  const sampleLines = [
    ...diff.added.slice(0, 3).map((t) => `+ ${t.title}`),
    ...diff.removed.slice(0, 3).map((t) => `- ${t.title}`),
  ];

  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="card-head">
      <h3>Diff vs "${escapeHtml(ws.name)}"</h3>
      <button type="button" class="btn btn-ghost btn-xs" id="btn-close-diff">Close</button>
    </div>
    <div class="diff-counts">
      <span class="diff-add">+${diff.added.length} new</span>
      <span class="diff-rem">-${diff.removed.length} missing</span>
      <span class="diff-same">=${diff.unchanged.length} same</span>
    </div>
    ${
      sampleLines.length > 0
        ? `<div class="mini-list">${sampleLines
            .map((line) => `<div class="mini-item">${escapeHtml(line)}</div>`)
            .join('')}</div>`
        : `<div class="meta-label">Current window matches this workspace identically.</div>`
    }
  `;

  banner.querySelector('#btn-close-diff')?.addEventListener('click', () => {
    state.activeDiffWorkspaceId = null;
    banner.classList.add('hidden');
  });
}

/* ===========================
 * TAB 3: FOCUS TIMER
 * =========================== */
function renderFocusPanel(): void {
  const focus = state.focusState;
  const stats = state.focusStats;

  const display = byId<HTMLDivElement>('timer-display');
  const statusText = byId<HTMLDivElement>('timer-status-text');
  const ring = document.getElementById('timer-ring-progress') as SVGCircleElement | null;

  const btnStart = byId<HTMLButtonElement>('btn-focus-start');
  const btnPause = byId<HTMLButtonElement>('btn-focus-pause');
  const btnResume = byId<HTMLButtonElement>('btn-focus-resume');
  const btnStop = byId<HTMLButtonElement>('btn-focus-stop');

  const isRunning = focus?.status === 'running';
  const isPaused = focus?.status === 'paused';
  const isCompleted = focus?.status === 'completed';

  const totalMs = (focus && (isRunning || isPaused) ? focus.durationMinutes : state.selectedFocusMinutes) * 60_000;
  const remainingMs = focus && (isRunning || isPaused)
    ? getRemainingMs(focus)
    : state.selectedFocusMinutes * 60_000;

  display.textContent = formatCountdown(remainingMs);

  if (isRunning) {
    statusText.textContent = `${focus!.label} · Blocking ${focus!.blockedDomains.length} sites`;
  } else if (isPaused) {
    statusText.textContent = `Paused · ${focus!.label}`;
  } else if (isCompleted) {
    statusText.textContent = 'Session complete! Great work.';
  } else {
    statusText.textContent = 'Ready to focus';
  }

  if (ring) {
    const progress = totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 1;
    ring.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - progress));
    ring.style.stroke = isPaused ? '#fbbf24' : isRunning ? '#38bdf8' : '#6366f1';
  }

  btnStart.classList.toggle('hidden', isRunning || isPaused);
  btnPause.classList.toggle('hidden', !isRunning);
  btnResume.classList.toggle('hidden', !isPaused);
  btnStop.classList.toggle('hidden', !(isRunning || isPaused));

  // Stats
  byId<HTMLSpanElement>('stat-streak').textContent = `${stats?.currentStreakDays ?? 0}d`;
  byId<HTMLSpanElement>('stat-minutes').textContent = `${stats?.totalFocusMinutes ?? 0}m`;
  byId<HTMLSpanElement>('stat-sessions').textContent = String(stats?.totalSessions ?? 0);

  // Blocklist chips
  byId<HTMLSpanElement>('blocklist-count').textContent = `${state.blockedDomains.length} domain${
    state.blockedDomains.length === 1 ? '' : 's'
  }`;

  const chips = byId<HTMLDivElement>('blocklist-chips');
  chips.innerHTML = '';

  if (state.blockedDomains.length === 0) {
    chips.innerHTML = `<span class="meta-label">No domains blocked during focus.</span>`;
  } else {
    for (const domain of state.blockedDomains) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.innerHTML = `
        <span>${escapeHtml(domain)}</span>
        <button type="button" class="chip-remove" aria-label="Remove ${escapeHtml(domain)}">&times;</button>
      `;
      chip.querySelector('.chip-remove')?.addEventListener('click', async () => {
        const nextDomains = state.blockedDomains.filter((d) => d !== domain);
        await sendFocusMessage({
          type: 'FOCUS_UPDATE_DOMAINS',
          payload: { blockedDomains: nextDomains },
        });
        renderFocusPanel();
        showToast(`Removed ${domain} from blocklist`);
      });
      chips.appendChild(chip);
    }
  }

  renderHeader();
}

function startCountdownTicker(): void {
  if (countdownTimer !== null) {
    window.clearInterval(countdownTimer);
  }
  countdownTimer = window.setInterval(() => {
    if (!state.focusState || state.focusState.status !== 'running') {
      return;
    }
    const remaining = getRemainingMs(state.focusState);
    if (remaining <= 0) {
      void sendFocusMessage({ type: 'FOCUS_GET_STATE' }).then(() => renderFocusPanel());
    } else {
      renderFocusPanel();
    }
  }, 1000);
}

/* ===========================
 * TAB 4: EXPORT & CLEAN
 * =========================== */
function getCurrentExportOutput(): { content: string; filename: string; mime: string } {
  const format = byId<HTMLSelectElement>('export-format-select').value as ExportFormat;
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === 'json') {
    return {
      content: exportToJson(state.liveTabs, { title: `FocusTab AI Backup (${dateStamp})` }),
      filename: `focustab-backup-${dateStamp}.json`,
      mime: 'application/json',
    };
  }

  if (format === 'urls') {
    return {
      content: exportToUrlList(state.liveTabs, { dedupe: true, cleanTracking: true }),
      filename: `focustab-urls-${dateStamp}.txt`,
      mime: 'text/plain',
    };
  }

  const includeFrontmatter = byId<HTMLInputElement>('opt-md-frontmatter').checked;
  const groupByCategory = byId<HTMLInputElement>('opt-md-grouped').checked;
  const includeCheckboxes = byId<HTMLInputElement>('opt-md-checkboxes').checked;

  return {
    content: exportToMarkdown(state.liveTabs, {
      title: `Browser Session ${dateStamp}`,
      includeFrontmatter,
      groupByCategory,
      includeCheckboxes,
      customRules: state.customRules,
    }),
    filename: `focustab-export-${dateStamp}.md`,
    mime: 'text/markdown',
  };
}

function renderExportAndCleanPanel(): void {
  // 1. Duplicates
  const dupReport = findDuplicateTabs(state.liveTabs);
  byId<HTMLSpanElement>('dup-count-badge').textContent = `${dupReport.totalDuplicates} found`;
  const dupBtn = byId<HTMLButtonElement>('btn-close-dupes');
  dupBtn.disabled = dupReport.duplicateTabIds.length === 0;
  dupBtn.textContent =
    dupReport.duplicateTabIds.length > 0
      ? `Close ${dupReport.duplicateTabIds.length} Duplicate Tab${dupReport.duplicateTabIds.length === 1 ? '' : 's'}`
      : 'No Duplicates Found';

  const dupList = byId<HTMLDivElement>('dup-preview-list');
  dupList.innerHTML = '';
  for (const group of dupReport.groups.slice(0, 5)) {
    const item = document.createElement('div');
    item.className = 'mini-item';
    item.textContent = `[${group.matchType}] ×${group.duplicates.length + 1} ${group.canonicalUrl}`;
    dupList.appendChild(item);
  }

  // 2. Tracking parameters
  const dirtyTabs = state.liveTabs
    .map((tab) => ({ tab, cleaned: cleanTrackingUrl(tab.url) }))
    .filter((entry) => entry.cleaned.removedParams.length > 0 && typeof entry.tab.id === 'number');

  byId<HTMLSpanElement>('tracker-count-badge').textContent = `${dirtyTabs.length} dirty`;
  const cleanBtn = byId<HTMLButtonElement>('btn-clean-trackers');
  cleanBtn.disabled = dirtyTabs.length === 0;
  cleanBtn.textContent =
    dirtyTabs.length > 0
      ? `Strip Trackers from ${dirtyTabs.length} Tab${dirtyTabs.length === 1 ? '' : 's'}`
      : 'All Tab URLs Are Clean';

  // 3. Export preview
  const format = byId<HTMLSelectElement>('export-format-select').value;
  byId<HTMLDivElement>('md-export-options').classList.toggle('hidden', format !== 'markdown');
  const output = getCurrentExportOutput();
  byId<HTMLPreElement>('export-preview').textContent = output.content.slice(0, 1400);
}

async function copyText(text: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMessage);
  } catch {
    showToast('Clipboard permission denied.');
  }
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ===========================
 * EVENT WIRING & BOOTSTRAP
 * =========================== */
function bindNavigation(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('.nav-btn');
  const panels = document.querySelectorAll<HTMLElement>('.tab-panel');

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      for (const b of buttons) {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
      }
      for (const panel of panels) {
        panel.classList.toggle('active', panel.id === `panel-${target}`);
      }
    });
  }
}

function bindEvents(): void {
  bindNavigation();

  // Smart Group
  byId<HTMLButtonElement>('btn-auto-group').addEventListener('click', () => {
    void handleAutoGroupWindow();
  });

  byId<HTMLButtonElement>('btn-ungroup-all').addEventListener('click', () => {
    void handleUngroupAll();
  });

  const skipPinnedCheckbox = byId<HTMLInputElement>('opt-skip-pinned');
  skipPinnedCheckbox.addEventListener('change', async () => {
    state.settings.skipPinnedWhenGrouping = skipPinnedCheckbox.checked;
    await saveSettings(state.settings);
    renderSmartGroupPanel();
  });

  byId<HTMLFormElement>('custom-rule-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const patternInput = byId<HTMLInputElement>('custom-rule-pattern');
    const categorySelect = byId<HTMLSelectElement>('custom-rule-category');
    const pattern = patternInput.value.trim().toLowerCase();
    const category = categorySelect.value as CategoryId;

    if (!pattern) return;

    state.customRules = [
      ...state.customRules.filter((r) => r.pattern !== pattern),
      { pattern, category },
    ];
    await saveCustomRules(state.customRules);
    patternInput.value = '';
    renderSmartGroupPanel();
    renderExportAndCleanPanel();
    showToast(`Saved rule "${pattern}" → ${CATEGORY_MAP[category].label}`);
  });

  // Workspaces
  byId<HTMLFormElement>('workspace-save-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const nameInput = byId<HTMLInputElement>('ws-name-input');
    const tagsInput = byId<HTMLInputElement>('ws-tags-input');

    const name = nameInput.value.trim();
    if (!name) return;

    const ws = createWorkspace(name, state.liveTabs, {
      tags: parseTagsInput(tagsInput.value),
      customRules: state.customRules,
    });

    if (ws.tabs.length === 0) {
      showToast('No web tabs to save in this window.');
      return;
    }

    state.workspaces = upsertWorkspace(state.workspaces, ws);
    await saveWorkspaces(state.workspaces);
    nameInput.value = '';
    tagsInput.value = '';
    renderWorkspacesPanel();
    showToast(`Saved workspace "${ws.name}" (${ws.tabs.length} tabs)`);
  });

  byId<HTMLInputElement>('ws-search-input').addEventListener('input', () => {
    renderWorkspacesPanel();
  });

  // Focus presets & custom minutes
  const presetButtons = document.querySelectorAll<HTMLButtonElement>('#focus-presets .preset-btn');
  const customMinutesInput = byId<HTMLInputElement>('focus-custom-minutes');

  for (const btn of presetButtons) {
    btn.addEventListener('click', () => {
      const minutes = clampFocusMinutes(Number(btn.dataset.minutes));
      state.selectedFocusMinutes = minutes;
      customMinutesInput.value = String(minutes);
      for (const b of presetButtons) {
        b.classList.toggle('active', b === btn);
      }
      renderFocusPanel();
    });
  }

  customMinutesInput.addEventListener('change', () => {
    const minutes = clampFocusMinutes(Number(customMinutesInput.value));
    state.selectedFocusMinutes = minutes;
    customMinutesInput.value = String(minutes);
    for (const b of presetButtons) {
      b.classList.toggle('active', Number(b.dataset.minutes) === minutes);
    }
    renderFocusPanel();
  });

  byId<HTMLButtonElement>('btn-focus-start').addEventListener('click', async () => {
    const label = byId<HTMLInputElement>('focus-label-input').value.trim() || 'Deep Work';
    const minutes = clampFocusMinutes(Number(customMinutesInput.value) || state.selectedFocusMinutes);
    state.selectedFocusMinutes = minutes;

    const synced = await sendFocusMessage({
      type: 'FOCUS_START',
      payload: {
        durationMinutes: minutes,
        label,
        blockedDomains: state.blockedDomains,
      },
    });
    if (synced) {
      renderFocusPanel();
      showToast(`Focus started (${minutes}m) — blocking ${synced.blockedDomains.length} domains`);
    }
  });

  byId<HTMLButtonElement>('btn-focus-pause').addEventListener('click', async () => {
    const synced = await sendFocusMessage({ type: 'FOCUS_PAUSE' });
    if (synced) {
      renderFocusPanel();
      showToast('Focus session paused (blocking temporarily lifted)');
    }
  });

  byId<HTMLButtonElement>('btn-focus-resume').addEventListener('click', async () => {
    const synced = await sendFocusMessage({ type: 'FOCUS_RESUME' });
    if (synced) {
      renderFocusPanel();
      showToast('Focus session resumed');
    }
  });

  byId<HTMLButtonElement>('btn-focus-stop').addEventListener('click', async () => {
    const synced = await sendFocusMessage({ type: 'FOCUS_STOP' });
    if (synced) {
      renderFocusPanel();
      showToast('Focus session stopped');
    }
  });

  byId<HTMLFormElement>('blocklist-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = byId<HTMLInputElement>('blocklist-input');
    const normalized = normalizeDomainPattern(input.value);
    if (!normalized) {
      showToast('Enter a valid domain (e.g. youtube.com)');
      return;
    }
    if (state.blockedDomains.includes(normalized)) {
      showToast(`${normalized} is already in blocklist`);
      input.value = '';
      return;
    }

    const synced = await sendFocusMessage({
      type: 'FOCUS_UPDATE_DOMAINS',
      payload: { blockedDomains: [...state.blockedDomains, normalized] },
    });
    if (synced) {
      input.value = '';
      renderFocusPanel();
      showToast(`Added ${normalized} to blocklist`);
    }
  });

  // Export & Clean
  byId<HTMLButtonElement>('btn-close-dupes').addEventListener('click', async () => {
    const report = findDuplicateTabs(state.liveTabs);
    if (report.duplicateTabIds.length === 0) return;

    await chrome.tabs.remove(report.duplicateTabIds);
    await refreshLiveTabs();
    showToast(`Closed ${report.duplicateTabIds.length} duplicate tab${report.duplicateTabIds.length === 1 ? '' : 's'}`);
  });

  byId<HTMLButtonElement>('btn-clean-trackers').addEventListener('click', async () => {
    let cleanedCount = 0;
    let paramsStripped = 0;

    for (const tab of state.liveTabs) {
      if (typeof tab.id !== 'number') continue;
      const result = cleanTrackingUrl(tab.url);
      if (result.removedParams.length > 0 && result.changed) {
        await chrome.tabs.update(tab.id, { url: result.normalizedUrl });
        cleanedCount += 1;
        paramsStripped += result.removedParams.length;
      }
    }

    await refreshLiveTabs();
    showToast(`Cleaned ${paramsStripped} tracker params across ${cleanedCount} tabs`);
  });

  for (const id of ['export-format-select', 'opt-md-frontmatter', 'opt-md-grouped', 'opt-md-checkboxes']) {
    byId<HTMLElement>(id).addEventListener('change', () => {
      renderExportAndCleanPanel();
    });
  }

  byId<HTMLButtonElement>('btn-copy-export').addEventListener('click', async () => {
    const { content, filename } = getCurrentExportOutput();
    await copyText(content, `Copied ${filename} to clipboard`);
  });

  byId<HTMLButtonElement>('btn-download-export').addEventListener('click', () => {
    const { content, filename, mime } = getCurrentExportOutput();
    downloadTextFile(filename, content, mime);
    showToast(`Downloaded ${filename}`);
  });
}

async function bootstrap(): Promise<void> {
  populateCategorySelect();
  bindEvents();

  const stored = await loadStorageState();
  state.workspaces = stored.workspaces;
  state.customRules = stored.customRules;
  state.settings = stored.settings;
  state.blockedDomains = stored.blockedDomains;
  state.focusState = stored.focusState;
  state.focusStats = stored.focusStats;
  state.selectedFocusMinutes = stored.settings.defaultFocusMinutes;

  byId<HTMLInputElement>('opt-skip-pinned').checked = stored.settings.skipPinnedWhenGrouping;
  byId<HTMLInputElement>('opt-md-frontmatter').checked = stored.settings.includeFrontmatterByDefault;
  byId<HTMLInputElement>('opt-md-checkboxes').checked = stored.settings.includeCheckboxesByDefault;
  byId<HTMLInputElement>('focus-custom-minutes').value = String(state.selectedFocusMinutes);

  await sendFocusMessage({ type: 'FOCUS_GET_STATE' });
  await refreshLiveTabs();
  renderFocusPanel();
  startCountdownTicker();
}

void bootstrap();
