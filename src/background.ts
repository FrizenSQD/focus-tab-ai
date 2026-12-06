import type {
  FocusSessionState,
  FocusSyncPayload,
  RuntimeMessage,
  RuntimeResponse,
} from './types/models.ts';
import {
  buildBlockRules,
  completeFocusSession,
  DNR_RULE_ID_BASE,
  DNR_RULE_ID_MAX,
  formatBadgeText,
  formatCountdown,
  getRemainingMs,
  normalizeDomainList,
  pauseFocusSession,
  recordCompletedSession,
  resumeFocusSession,
  startFocusSession,
  stopFocusSession,
} from './core/focus.ts';
import { loadStorageState, saveFocusBundle } from './chrome/storage.ts';

const ALARM_SESSION_END = 'focustab-session-end';
const ALARM_BADGE_TICK = 'focustab-badge-tick';

const BADGE_RUNNING_COLOR = '#0ea5e9';
const BADGE_PAUSED_COLOR = '#f59e0b';

async function syncBlockingRules(active: boolean, domains: readonly string[]): Promise<void> {
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existingRules
    .filter((rule) => rule.id >= DNR_RULE_ID_BASE && rule.id <= DNR_RULE_ID_MAX)
    .map((rule) => rule.id);

  const addRules = active ? buildBlockRules(domains, DNR_RULE_ID_BASE) : [];

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules,
  });
}

async function syncBadge(state: FocusSessionState, now: number = Date.now()): Promise<void> {
  if (state.status === 'running') {
    const remainingMs = getRemainingMs(state, now);
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_RUNNING_COLOR });
    await chrome.action.setBadgeText({ text: formatBadgeText(remainingMs) });
    await chrome.action.setTitle({
      title: `FocusTab AI — Focusing (${formatCountdown(remainingMs)} left)`,
    });
    return;
  }

  if (state.status === 'paused') {
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_PAUSED_COLOR });
    await chrome.action.setBadgeText({ text: 'II' });
    await chrome.action.setTitle({
      title: `FocusTab AI — Paused (${formatCountdown(state.remainingMs)} remaining)`,
    });
    return;
  }

  await chrome.action.setBadgeText({ text: '' });
  await chrome.action.setTitle({ title: 'FocusTab AI' });
}

async function clearFocusAlarms(): Promise<void> {
  await Promise.all([
    chrome.alarms.clear(ALARM_SESSION_END),
    chrome.alarms.clear(ALARM_BADGE_TICK),
  ]);
}

async function scheduleFocusAlarms(state: FocusSessionState): Promise<void> {
  await clearFocusAlarms();
  if (state.status !== 'running' || state.endsAt === null) {
    return;
  }

  await chrome.alarms.create(ALARM_SESSION_END, { when: state.endsAt });
  await chrome.alarms.create(ALARM_BADGE_TICK, {
    delayInMinutes: 1,
    periodInMinutes: 1,
  });
}

async function finalizeRunningSession(now: number = Date.now()): Promise<FocusSyncPayload> {
  const storage = await loadStorageState();
  const completedState = completeFocusSession(storage.focusState);
  const updatedStats = recordCompletedSession(
    storage.focusStats,
    storage.focusState.durationMinutes,
    new Date(now),
  );

  await saveFocusBundle({
    focusState: completedState,
    focusStats: updatedStats,
  });
  await clearFocusAlarms();
  await syncBlockingRules(false, []);
  await syncBadge(completedState, now);

  return {
    focusState: completedState,
    focusStats: updatedStats,
    blockedDomains: storage.blockedDomains,
  };
}

async function reconcileFocusSession(now: number = Date.now()): Promise<FocusSyncPayload> {
  const storage = await loadStorageState();
  const state = storage.focusState;

  if (state.status === 'running') {
    const remainingMs = getRemainingMs(state, now);
    if (remainingMs <= 0) {
      return finalizeRunningSession(now);
    }

    await syncBlockingRules(true, state.blockedDomains);
    await scheduleFocusAlarms(state);
    await syncBadge(state, now);
  } else {
    await clearFocusAlarms();
    await syncBlockingRules(false, []);
    await syncBadge(state, now);
  }

  return {
    focusState: state,
    focusStats: storage.focusStats,
    blockedDomains: storage.blockedDomains,
  };
}

async function handleRuntimeMessage(
  message: RuntimeMessage,
): Promise<RuntimeResponse<FocusSyncPayload>> {
  const now = Date.now();
  const storage = await loadStorageState();

  switch (message.type) {
    case 'FOCUS_GET_STATE': {
      const synced = await reconcileFocusSession(now);
      return { ok: true, data: synced };
    }

    case 'FOCUS_START': {
      const domains = message.payload.blockedDomains
        ? normalizeDomainList(message.payload.blockedDomains)
        : storage.blockedDomains;

      const nextState = startFocusSession({
        durationMinutes: message.payload.durationMinutes,
        label: message.payload.label,
        blockedDomains: domains,
        now,
      });

      await saveFocusBundle({
        focusState: nextState,
        blockedDomains: domains,
      });
      await syncBlockingRules(true, domains);
      await scheduleFocusAlarms(nextState);
      await syncBadge(nextState, now);

      return {
        ok: true,
        data: {
          focusState: nextState,
          focusStats: storage.focusStats,
          blockedDomains: domains,
        },
      };
    }

    case 'FOCUS_PAUSE': {
      const nextState = pauseFocusSession(storage.focusState, now);
      await saveFocusBundle({ focusState: nextState });
      await clearFocusAlarms();
      await syncBlockingRules(false, []);
      await syncBadge(nextState, now);

      return {
        ok: true,
        data: {
          focusState: nextState,
          focusStats: storage.focusStats,
          blockedDomains: storage.blockedDomains,
        },
      };
    }

    case 'FOCUS_RESUME': {
      const nextState = resumeFocusSession(storage.focusState, now);
      await saveFocusBundle({ focusState: nextState });
      if (nextState.status === 'running') {
        await syncBlockingRules(true, nextState.blockedDomains);
        await scheduleFocusAlarms(nextState);
      }
      await syncBadge(nextState, now);

      return {
        ok: true,
        data: {
          focusState: nextState,
          focusStats: storage.focusStats,
          blockedDomains: storage.blockedDomains,
        },
      };
    }

    case 'FOCUS_STOP': {
      const nextState = stopFocusSession(storage.focusState);
      await saveFocusBundle({ focusState: nextState });
      await clearFocusAlarms();
      await syncBlockingRules(false, []);
      await syncBadge(nextState, now);

      return {
        ok: true,
        data: {
          focusState: nextState,
          focusStats: storage.focusStats,
          blockedDomains: storage.blockedDomains,
        },
      };
    }

    case 'FOCUS_UPDATE_DOMAINS': {
      const domains = normalizeDomainList(message.payload.blockedDomains);
      const nextState: FocusSessionState = {
        ...storage.focusState,
        blockedDomains: domains,
      };
      await saveFocusBundle({
        focusState: nextState,
        blockedDomains: domains,
      });

      if (nextState.status === 'running') {
        await syncBlockingRules(true, domains);
      }

      return {
        ok: true,
        data: {
          focusState: nextState,
          focusStats: storage.focusStats,
          blockedDomains: domains,
        },
      };
    }

    default:
      return { ok: false, error: 'Unsupported runtime message type.' };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void reconcileFocusSession();
});

chrome.runtime.onStartup.addListener(() => {
  void reconcileFocusSession();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_SESSION_END) {
    void finalizeRunningSession();
  } else if (alarm.name === ALARM_BADGE_TICK) {
    void reconcileFocusSession();
  }
});

chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
  const message = rawMessage as RuntimeMessage | undefined;
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
    return false;
  }

  void handleRuntimeMessage(message)
    .then((response) => sendResponse(response))
    .catch((err: unknown) => {
      const errorMessage = err instanceof Error ? err.message : String(err);
      sendResponse({ ok: false, error: errorMessage } satisfies RuntimeResponse);
    });

  return true;
});
