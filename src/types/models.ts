export type CategoryId =
  | 'ai-research'
  | 'code-dev'
  | 'docs-reading'
  | 'comms'
  | 'media'
  | 'finance-admin'
  | 'shopping'
  | 'other';

export type ChromeGroupColor =
  | 'grey'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'cyan'
  | 'orange';

export interface CategoryDefinition {
  id: CategoryId;
  label: string;
  shortLabel: string;
  color: ChromeGroupColor;
  accentHex: string;
  description: string;
}

export interface TabItem {
  id?: number;
  windowId?: number;
  title: string;
  url: string;
  favIconUrl?: string;
  pinned?: boolean;
  active?: boolean;
  groupId?: number;
  index?: number;
}

export interface CustomDomainRule {
  pattern: string;
  category: CategoryId;
  note?: string;
}

export interface ClassificationResult {
  tab: TabItem;
  category: CategoryId;
  confidence: number;
  reason: string;
  matchedRule?: string;
}

export interface TabGroupPlan {
  category: CategoryId;
  label: string;
  color: ChromeGroupColor;
  accentHex: string;
  tabs: ClassificationResult[];
}

export interface NormalizeOptions {
  stripTrackingParams?: boolean;
  stripHash?: boolean;
  stripTrailingSlash?: boolean;
  lowercaseHost?: boolean;
  sortQueryParams?: boolean;
  stripWww?: boolean;
}

export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  changed: boolean;
  removedParams: string[];
  isSpecialScheme: boolean;
}

export interface DuplicateGroup {
  canonicalUrl: string;
  keep: TabItem;
  duplicates: TabItem[];
  matchType: 'exact' | 'canonical';
}

export interface DuplicateReport {
  groups: DuplicateGroup[];
  duplicateTabIds: number[];
  totalDuplicates: number;
  totalScanned: number;
}

export interface WorkspaceTab {
  title: string;
  url: string;
  pinned?: boolean;
  category?: CategoryId;
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  tabs: WorkspaceTab[];
}

export interface WorkspaceDiff {
  workspaceId: string;
  workspaceName: string;
  added: WorkspaceTab[];
  removed: WorkspaceTab[];
  unchanged: WorkspaceTab[];
}

export interface WorkspacesBackupEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  workspaces: Workspace[];
}

export type ExportFormat = 'markdown' | 'json' | 'urls';

export interface MarkdownExportOptions {
  title?: string;
  source?: string;
  tags?: string[];
  includeFrontmatter?: boolean;
  groupByCategory?: boolean;
  includeCheckboxes?: boolean;
  includeDomainSummary?: boolean;
  customRules?: CustomDomainRule[];
  generatedAt?: string;
}

export interface UrlExportOptions {
  dedupe?: boolean;
  cleanTracking?: boolean;
}

export type FocusStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface FocusSessionState {
  active: boolean;
  status: FocusStatus;
  label: string;
  durationMinutes: number;
  startedAt: number | null;
  endsAt: number | null;
  remainingMs: number;
  blockedDomains: string[];
}

export interface FocusDailyEntry {
  date: string;
  minutes: number;
  sessions: number;
}

export interface FocusStats {
  totalSessions: number;
  totalFocusMinutes: number;
  currentStreakDays: number;
  longestStreakDays: number;
  lastCompletedDate: string | null;
  history: FocusDailyEntry[];
}

export type DnrResourceType = 'main_frame' | 'sub_frame';

export interface DnrBlockRule {
  id: number;
  priority: number;
  action: {
    type: 'block';
  };
  condition: {
    urlFilter: string;
    resourceTypes: DnrResourceType[];
  };
}

export interface UserSettings {
  skipPinnedWhenGrouping: boolean;
  defaultFocusMinutes: number;
  includeFrontmatterByDefault: boolean;
  includeCheckboxesByDefault: boolean;
}

export interface ExtensionStorageState {
  workspaces: Workspace[];
  customRules: CustomDomainRule[];
  focusState: FocusSessionState;
  focusStats: FocusStats;
  blockedDomains: string[];
  settings: UserSettings;
}

export type RuntimeMessage =
  | { type: 'FOCUS_GET_STATE' }
  | {
      type: 'FOCUS_START';
      payload: {
        durationMinutes: number;
        label?: string;
        blockedDomains?: string[];
      };
    }
  | { type: 'FOCUS_PAUSE' }
  | { type: 'FOCUS_RESUME' }
  | { type: 'FOCUS_STOP' }
  | {
      type: 'FOCUS_UPDATE_DOMAINS';
      payload: {
        blockedDomains: string[];
      };
    };

export interface RuntimeResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface FocusSyncPayload {
  focusState: FocusSessionState;
  focusStats: FocusStats;
  blockedDomains: string[];
}
