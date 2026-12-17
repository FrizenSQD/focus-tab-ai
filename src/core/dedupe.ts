import type {
  DuplicateGroup,
  DuplicateReport,
  NormalizedUrlResult,
  NormalizeOptions,
  TabItem,
} from '../types/models.ts';

export const TRACKING_PARAM_PREFIXES: readonly string[] = [
  'utm_',
  'mc_',
  'oly_',
  'vero_',
  'pk_',
  'mtm_',
  'hsa_',
  'ga_',
  'wicked',
] as const;

export const GLOBAL_TRACKING_PARAMS: ReadonlySet<string> = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'yclid',
  'twclid',
  'ttclid',
  'li_fat_id',
  'igshid',
  'igsh',
  '_hsenc',
  '_hsmi',
  'hsctatracking',
  'mkt_tok',
  'trk',
  'trkcampaign',
  'ref_src',
  'ref_url',
  'spm',
  'scm',
  'sc_cid',
  'ck_subscriber_id',
  'rb_clickid',
  's_cid',
  'icid',
  'ncid',
  'ocid',
  'zanpid',
  'ef_id',
  's_kwcid',
  '_openstat',
]);

const DOMAIN_SPECIFIC_TRACKING_PARAMS: ReadonlyArray<{
  domain: string;
  params: ReadonlySet<string>;
}> = [
  {
    domain: 'youtube.com',
    params: new Set(['si', 'feature', 'pp']),
  },
  {
    domain: 'youtu.be',
    params: new Set(['si', 'feature']),
  },
  {
    domain: 'spotify.com',
    params: new Set(['si', 'nd', 'pt']),
  },
  {
    domain: 'x.com',
    params: new Set(['s', 't']),
  },
  {
    domain: 'twitter.com',
    params: new Set(['s', 't']),
  },
  {
    domain: 'amazon.com',
    params: new Set(['ref_', 'qid', 'sr', 'sprefix', 'dib', 'dib_tag', 'crid', 'keywords']),
  },
];

const SPECIAL_PROTOCOLS = new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'brave:',
  'about:',
  'javascript:',
  'data:',
  'file:',
  'devtools:',
  'view-source:',
]);

function hostMatches(hostname: string, domain: string): boolean {
  const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
  return cleanHost === domain || cleanHost.endsWith(`.${domain}`);
}

export function isTrackingParam(paramName: string, hostname: string): boolean {
  const key = paramName.toLowerCase();

  if (GLOBAL_TRACKING_PARAMS.has(key)) {
    return true;
  }

  for (const prefix of TRACKING_PARAM_PREFIXES) {
    if (key.startsWith(prefix)) {
      return true;
    }
  }

  for (const rule of DOMAIN_SPECIFIC_TRACKING_PARAMS) {
    if (hostMatches(hostname, rule.domain) && rule.params.has(key)) {
      return true;
    }
  }

  return false;
}

function isSpaHashRoute(hash: string): boolean {
  // Preserve client-side SPA routes like "#/settings" or "#!/home"
  return hash.startsWith('#/') || hash.startsWith('#!/');
}

export function normalizeUrl(
  rawUrl: string,
  options: NormalizeOptions = {},
): NormalizedUrlResult {
  const {
    stripTrackingParams = true,
    stripHash = false,
    stripTrailingSlash = true,
    lowercaseHost = true,
    sortQueryParams = true,
    stripWww = true,
  } = options;

  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      originalUrl: rawUrl,
      normalizedUrl: '',
      changed: false,
      removedParams: [],
      isSpecialScheme: true,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      originalUrl: rawUrl,
      normalizedUrl: trimmed,
      changed: false,
      removedParams: [],
      isSpecialScheme: true,
    };
  }

  if (SPECIAL_PROTOCOLS.has(parsed.protocol) || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
    return {
      originalUrl: rawUrl,
      normalizedUrl: trimmed,
      changed: false,
      removedParams: [],
      isSpecialScheme: true,
    };
  }

  const removedParams: string[] = [];
  const hostname = lowercaseHost ? parsed.hostname.toLowerCase() : parsed.hostname;
  const finalHost = stripWww ? hostname.replace(/^www\./i, '') : hostname;

  // Remove default ports (:80 for http, :443 for https)
  let port = parsed.port;
  if ((parsed.protocol === 'http:' && port === '80') || (parsed.protocol === 'https:' && port === '443')) {
    port = '';
  }

  // Filter & optionally sort query parameters
  const keptParams: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (stripTrackingParams && isTrackingParam(key, hostname)) {
      removedParams.push(key);
    } else {
      keptParams.push([key, value]);
    }
  }

  if (sortQueryParams && keptParams.length > 1) {
    keptParams.sort(([aKey, aVal], [bKey, bVal]) => {
      const keyCmp = aKey.localeCompare(bKey);
      return keyCmp !== 0 ? keyCmp : aVal.localeCompare(bVal);
    });
  }

  const nextSearch = new URLSearchParams();
  for (const [k, v] of keptParams) {
    nextSearch.append(k, v);
  }

  // Normalize pathname trailing slashes
  let pathname = parsed.pathname || '/';
  if (stripTrailingSlash) {
    if (pathname.length > 1) {
      pathname = pathname.replace(/\/+$/, '');
    } else if (pathname === '/') {
      pathname = '';
    }
  }

  // Handle hash fragments (preserve SPA routes)
  let hash = parsed.hash;
  if (stripHash && hash && !isSpaHashRoute(hash)) {
    hash = '';
  }

  const auth = parsed.username
    ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ''}@`
    : '';
  const portSegment = port ? `:${port}` : '';
  const queryString = nextSearch.toString();
  const searchSegment = queryString ? `?${queryString}` : '';

  const normalizedUrl = `${parsed.protocol}//${auth}${finalHost}${portSegment}${pathname}${searchSegment}${hash}`;

  return {
    originalUrl: rawUrl,
    normalizedUrl,
    changed: normalizedUrl !== trimmed,
    removedParams,
    isSpecialScheme: false,
  };
}

/**
 * Gently strips tracking query parameters from a live tab URL without altering
 * hostnames (`www.`), hash fragments, or parameter ordering.
 */
export function cleanTrackingUrl(rawUrl: string): NormalizedUrlResult {
  return normalizeUrl(rawUrl, {
    stripTrackingParams: true,
    stripHash: false,
    stripTrailingSlash: false,
    lowercaseHost: true,
    sortQueryParams: false,
    stripWww: false,
  });
}

function compareTabKeepPriority(a: TabItem, b: TabItem): number {
  // 1. Prefer keeping pinned tabs
  if (Boolean(a.pinned) !== Boolean(b.pinned)) {
    return a.pinned ? -1 : 1;
  }
  // 2. Prefer keeping currently active tab
  if (Boolean(a.active) !== Boolean(b.active)) {
    return a.active ? -1 : 1;
  }
  // 3. Otherwise keep the leftmost tab (lowest index), then lowest id
  const indexA = a.index ?? Number.MAX_SAFE_INTEGER;
  const indexB = b.index ?? Number.MAX_SAFE_INTEGER;
  if (indexA !== indexB) {
    return indexA - indexB;
  }
  const idA = a.id ?? Number.MAX_SAFE_INTEGER;
  const idB = b.id ?? Number.MAX_SAFE_INTEGER;
  return idA - idB;
}

export interface FindDuplicatesOptions extends NormalizeOptions {
  ignoreInternal?: boolean;
}

export function findDuplicateTabs(
  tabs: readonly TabItem[],
  options: FindDuplicatesOptions = {},
): DuplicateReport {
  const { ignoreInternal = true, ...normalizeOptions } = options;

  const grouped = new Map<string, TabItem[]>();
  let totalScanned = 0;

  for (const tab of tabs) {
    const result = normalizeUrl(tab.url, normalizeOptions);
    if (!result.normalizedUrl) continue;
    if (ignoreInternal && result.isSpecialScheme) continue;

    totalScanned += 1;
    const key = result.normalizedUrl;
    const list = grouped.get(key);
    if (list) {
      list.push(tab);
    } else {
      grouped.set(key, [tab]);
    }
  }

  const groups: DuplicateGroup[] = [];
  const duplicateTabIds: number[] = [];

  for (const [canonicalUrl, bucket] of grouped.entries()) {
    if (bucket.length < 2) continue;

    const sorted = [...bucket].sort(compareTabKeepPriority);
    const keep = sorted[0]!;
    const duplicates = sorted.slice(1);
    const allExact = bucket.every((item) => item.url.trim() === keep.url.trim());

    for (const dup of duplicates) {
      if (typeof dup.id === 'number') {
        duplicateTabIds.push(dup.id);
      }
    }

    groups.push({
      canonicalUrl,
      keep,
      duplicates,
      matchType: allExact ? 'exact' : 'canonical',
    });
  }

  const totalDuplicates = groups.reduce((sum, group) => sum + group.duplicates.length, 0);

  return {
    groups,
    duplicateTabIds,
    totalDuplicates,
    totalScanned,
  };
}
