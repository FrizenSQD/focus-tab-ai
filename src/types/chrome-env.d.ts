// Minimal ambient declarations for Chrome Manifest V3 APIs used by FocusTab AI.
// Keeps the repository 100% zero-dependency while preserving strict TypeScript safety.

declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      id?: string;
      url?: string;
      tab?: tabs.Tab;
    }

    const lastError: { message?: string } | undefined;

    function sendMessage<TMessage = unknown, TResponse = unknown>(
      message: TMessage,
    ): Promise<TResponse>;

    const onInstalled: {
      addListener(callback: (details: { reason: string }) => void): void;
    };

    const onStartup: {
      addListener(callback: () => void): void;
    };

    const onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
  }

  namespace tabs {
    interface Tab {
      id?: number;
      index: number;
      windowId: number;
      title?: string;
      url?: string;
      pendingUrl?: string;
      favIconUrl?: string;
      pinned: boolean;
      active: boolean;
      groupId: number;
    }

    interface QueryInfo {
      currentWindow?: boolean;
      active?: boolean;
      pinned?: boolean;
      windowId?: number;
    }

    interface CreateProperties {
      url?: string;
      active?: boolean;
      pinned?: boolean;
      windowId?: number;
    }

    interface UpdateProperties {
      url?: string;
      active?: boolean;
      pinned?: boolean;
    }

    function query(queryInfo: QueryInfo): Promise<Tab[]>;
    function create(createProperties: CreateProperties): Promise<Tab>;
    function update(tabId: number, updateProperties: UpdateProperties): Promise<Tab>;
    function remove(tabIds: number | number[]): Promise<void>;
    function group(options: { tabIds: number | number[]; groupId?: number }): Promise<number>;
    function ungroup(tabIds: number | number[]): Promise<void>;
  }

  namespace tabGroups {
    type ColorEnum =
      | 'grey'
      | 'blue'
      | 'red'
      | 'yellow'
      | 'green'
      | 'pink'
      | 'purple'
      | 'cyan'
      | 'orange';

    interface TabGroup {
      id: number;
      collapsed: boolean;
      color: ColorEnum;
      title?: string;
      windowId: number;
    }

    function update(
      groupId: number,
      updateProperties: { title?: string; color?: ColorEnum; collapsed?: boolean },
    ): Promise<TabGroup>;

    function query(queryInfo: { windowId?: number }): Promise<TabGroup[]>;
  }

  namespace storage {
    interface StorageArea {
      get<T = Record<string, unknown>>(
        keys?: string | string[] | Record<string, unknown> | null,
      ): Promise<T>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }

    const local: StorageArea;
  }

  namespace alarms {
    interface Alarm {
      name: string;
      scheduledTime: number;
      periodInMinutes?: number;
    }

    interface AlarmCreateInfo {
      when?: number;
      delayInMinutes?: number;
      periodInMinutes?: number;
    }

    function create(name: string, alarmInfo: AlarmCreateInfo): Promise<void>;
    function clear(name: string): Promise<boolean>;
    function get(name: string): Promise<Alarm | undefined>;

    const onAlarm: {
      addListener(callback: (alarm: Alarm) => void): void;
    };
  }

  namespace declarativeNetRequest {
    interface Rule {
      id: number;
      priority?: number;
      action: {
        type: 'block' | 'allow' | 'redirect' | 'upgradeScheme' | 'modifyHeaders';
      };
      condition: {
        urlFilter?: string;
        resourceTypes?: string[];
      };
    }

    function getDynamicRules(): Promise<Rule[]>;
    function updateDynamicRules(options: {
      removeRuleIds?: number[];
      addRules?: Rule[];
    }): Promise<void>;
  }

  namespace action {
    function setBadgeText(details: { text: string; tabId?: number }): Promise<void>;
    function setBadgeBackgroundColor(details: {
      color: string;
      tabId?: number;
    }): Promise<void>;
    function setTitle(details: { title: string; tabId?: number }): Promise<void>;
  }
}
