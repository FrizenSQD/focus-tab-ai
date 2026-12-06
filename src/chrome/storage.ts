import type {
  CustomDomainRule,
  ExtensionStorageState,
  FocusSessionState,
  FocusStats,
  UserSettings,
  Workspace,
} from '../types/models.ts';
import {
  createEmptyFocusStats,
  createIdleFocusState,
  DEFAULT_DISTRACTION_DOMAINS,
  normalizeDomainList,
} from '../core/focus.ts';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  skipPinnedWhenGrouping: true,
  defaultFocusMinutes: 25,
  includeFrontmatterByDefault: true,
  includeCheckboxesByDefault: false,
};

export function createDefaultStorageState(): ExtensionStorageState {
  const blockedDomains = [...DEFAULT_DISTRACTION_DOMAINS];
  return {
    workspaces: [],
    customRules: [],
    focusState: createIdleFocusState(blockedDomains, DEFAULT_USER_SETTINGS.defaultFocusMinutes),
    focusStats: createEmptyFocusStats(),
    blockedDomains,
    settings: { ...DEFAULT_USER_SETTINGS },
  };
}

export async function loadStorageState(): Promise<ExtensionStorageState> {
  const defaults = createDefaultStorageState();
  const raw = await chrome.storage.local.get([
    'workspaces',
    'customRules',
    'focusState',
    'focusStats',
    'blockedDomains',
    'settings',
  ]);

  const blockedDomains = Array.isArray(raw.blockedDomains)
    ? normalizeDomainList(raw.blockedDomains as string[])
    : defaults.blockedDomains;

  const settings: UserSettings = {
    ...defaults.settings,
    ...(raw.settings && typeof raw.settings === 'object'
      ? (raw.settings as Partial<UserSettings>)
      : {}),
  };

  const focusState: FocusSessionState =
    raw.focusState && typeof raw.focusState === 'object'
      ? {
          ...defaults.focusState,
          ...(raw.focusState as Partial<FocusSessionState>),
          blockedDomains: Array.isArray((raw.focusState as Partial<FocusSessionState>).blockedDomains)
            ? normalizeDomainList((raw.focusState as Partial<FocusSessionState>).blockedDomains!)
            : blockedDomains,
        }
      : createIdleFocusState(blockedDomains, settings.defaultFocusMinutes);

  const focusStats: FocusStats =
    raw.focusStats && typeof raw.focusStats === 'object'
      ? {
          ...defaults.focusStats,
          ...(raw.focusStats as Partial<FocusStats>),
          history: Array.isArray((raw.focusStats as Partial<FocusStats>).history)
            ? (raw.focusStats as FocusStats).history
            : [],
        }
      : defaults.focusStats;

  return {
    workspaces: Array.isArray(raw.workspaces) ? (raw.workspaces as Workspace[]) : [],
    customRules: Array.isArray(raw.customRules) ? (raw.customRules as CustomDomainRule[]) : [],
    focusState,
    focusStats,
    blockedDomains,
    settings,
  };
}

export async function saveWorkspaces(workspaces: readonly Workspace[]): Promise<void> {
  await chrome.storage.local.set({ workspaces: [...workspaces] });
}

export async function saveCustomRules(customRules: readonly CustomDomainRule[]): Promise<void> {
  await chrome.storage.local.set({ customRules: [...customRules] });
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

export async function saveFocusBundle(bundle: {
  focusState?: FocusSessionState;
  focusStats?: FocusStats;
  blockedDomains?: readonly string[];
}): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (bundle.focusState !== undefined) payload.focusState = bundle.focusState;
  if (bundle.focusStats !== undefined) payload.focusStats = bundle.focusStats;
  if (bundle.blockedDomains !== undefined) {
    payload.blockedDomains = normalizeDomainList(bundle.blockedDomains);
  }
  await chrome.storage.local.set(payload);
}
