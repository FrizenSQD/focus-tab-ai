import type {
  DnrBlockRule,
  FocusDailyEntry,
  FocusSessionState,
  FocusStats,
} from '../types/models.ts';

export const DNR_RULE_ID_BASE = 41000;
export const DNR_RULE_ID_MAX = 41999;

export const FOCUS_PRESET_MINUTES: readonly number[] = [15, 25, 50, 90] as const;

export const DEFAULT_DISTRACTION_DOMAINS: readonly string[] = [
  'youtube.com',
  'x.com',
  'twitter.com',
  'reddit.com',
  'instagram.com',
  'tiktok.com',
  'facebook.com',
  'twitch.tv',
  'netflix.com',
  'news.ycombinator.com',
] as const;

const DOMAIN_LABEL_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomainPattern(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  let candidate = trimmed;

  // Accept full URLs pasted by users, e.g. https://www.reddit.com/r/programming
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      candidate = parsed.hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    // Strip wildcard prefix, path, query, port
    candidate = candidate
      .replace(/^\*\./, '')
      .replace(/^www\./, '')
      .split('/')[0]!
      .split('?')[0]!
      .split('#')[0]!
      .split(':')[0]!;
  }

  candidate = candidate.replace(/^www\./, '').replace(/\.+$/, '');

  if (!candidate || candidate.length > 253) return null;
  if (!DOMAIN_LABEL_REGEX.test(candidate)) return null;

  return candidate;
}

export function normalizeDomainList(domains: readonly string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const raw of domains) {
    const normalized = normalizeDomainPattern(raw);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }

  return clean;
}

/**
 * Generates Manifest V3 declarativeNetRequest dynamic block rules.
 * Uses `||domain^` filter syntax so `example.com`, `www.example.com`, and
 * subdomains are blocked without false-matching `notexample.com`.
 */
export function buildBlockRules(
  domains: readonly string[],
  baseId: number = DNR_RULE_ID_BASE,
): DnrBlockRule[] {
  const cleanDomains = normalizeDomainList(domains);
  const maxRules = Math.max(0, DNR_RULE_ID_MAX - baseId + 1);
  const bounded = cleanDomains.slice(0, maxRules);

  return bounded.map((domain, index) => ({
    id: baseId + index,
    priority: 1,
    action: {
      type: 'block',
    },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: ['main_frame', 'sub_frame'],
    },
  }));
}

export function createIdleFocusState(
  blockedDomains: readonly string[] = DEFAULT_DISTRACTION_DOMAINS,
  defaultMinutes = 25,
): FocusSessionState {
  const safeMinutes = clampFocusMinutes(defaultMinutes);
  return {
    active: false,
    status: 'idle',
    label: 'Deep Work',
    durationMinutes: safeMinutes,
    startedAt: null,
    endsAt: null,
    remainingMs: safeMinutes * 60_000,
    blockedDomains: normalizeDomainList(blockedDomains),
  };
}

export function createEmptyFocusStats(): FocusStats {
  return {
    totalSessions: 0,
    totalFocusMinutes: 0,
    currentStreakDays: 0,
    longestStreakDays: 0,
    lastCompletedDate: null,
    history: [],
  };
}

export function clampFocusMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 25;
  return Math.max(1, Math.min(240, Math.round(minutes)));
}

export interface StartFocusParams {
  durationMinutes: number;
  label?: string;
  blockedDomains: readonly string[];
  now?: number;
}

export function startFocusSession(params: StartFocusParams): FocusSessionState {
  const durationMinutes = clampFocusMinutes(params.durationMinutes);
  const now = params.now ?? Date.now();
  const durationMs = durationMinutes * 60_000;
  const label = (params.label || 'Deep Work').trim() || 'Deep Work';

  return {
    active: true,
    status: 'running',
    label,
    durationMinutes,
    startedAt: now,
    endsAt: now + durationMs,
    remainingMs: durationMs,
    blockedDomains: normalizeDomainList(params.blockedDomains),
  };
}

export function getRemainingMs(state: FocusSessionState, now: number = Date.now()): number {
  if (state.status === 'running' && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now);
  }
  return Math.max(0, state.remainingMs);
}

export function pauseFocusSession(
  state: FocusSessionState,
  now: number = Date.now(),
): FocusSessionState {
  if (state.status !== 'running') {
    return state;
  }
  const remainingMs = getRemainingMs(state, now);
  return {
    ...state,
    active: false,
    status: 'paused',
    endsAt: null,
    remainingMs,
  };
}

export function resumeFocusSession(
  state: FocusSessionState,
  now: number = Date.now(),
): FocusSessionState {
  if (state.status !== 'paused' || state.remainingMs <= 0) {
    return state;
  }
  return {
    ...state,
    active: true,
    status: 'running',
    endsAt: now + state.remainingMs,
  };
}

export function stopFocusSession(state: FocusSessionState): FocusSessionState {
  return createIdleFocusState(state.blockedDomains, state.durationMinutes);
}

export function completeFocusSession(state: FocusSessionState): FocusSessionState {
  return {
    ...state,
    active: false,
    status: 'completed',
    endsAt: null,
    remainingMs: 0,
  };
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number): string => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Formats compact badge text (<= 4 chars) for the Chrome extension action icon.
 */
export function formatBadgeText(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  if (totalSeconds <= 0) return '';
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.ceil(totalSeconds / 60);
  if (minutes >= 100) {
    return `${Math.round(minutes / 60)}h`;
  }
  return `${minutes}m`;
}

export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function diffCalendarDaysUtc(earlierDateKey: string, laterDateKey: string): number {
  const a = Date.parse(`${earlierDateKey}T00:00:00Z`);
  const b = Date.parse(`${laterDateKey}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function recordCompletedSession(
  stats: FocusStats,
  durationMinutes: number,
  completedAt: Date = new Date(),
): FocusStats {
  const safeMinutes = clampFocusMinutes(durationMinutes);
  const dateKey = toUtcDateKey(completedAt);

  let nextStreak = stats.currentStreakDays;
  if (!stats.lastCompletedDate) {
    nextStreak = 1;
  } else {
    const gap = diffCalendarDaysUtc(stats.lastCompletedDate, dateKey);
    if (gap === 0) {
      nextStreak = Math.max(1, stats.currentStreakDays);
    } else if (gap === 1) {
      nextStreak = stats.currentStreakDays + 1;
    } else if (gap > 1) {
      nextStreak = 1;
    }
  }

  const longestStreakDays = Math.max(stats.longestStreakDays, nextStreak);

  const historyMap = new Map<string, FocusDailyEntry>();
  for (const entry of stats.history) {
    historyMap.set(entry.date, { ...entry });
  }
  const existing = historyMap.get(dateKey);
  if (existing) {
    existing.minutes += safeMinutes;
    existing.sessions += 1;
  } else {
    historyMap.set(dateKey, {
      date: dateKey,
      minutes: safeMinutes,
      sessions: 1,
    });
  }

  const history = [...historyMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  return {
    totalSessions: stats.totalSessions + 1,
    totalFocusMinutes: stats.totalFocusMinutes + safeMinutes,
    currentStreakDays: nextStreak,
    longestStreakDays,
    lastCompletedDate: dateKey,
    history,
  };
}
