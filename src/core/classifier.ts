import type {
  CategoryDefinition,
  CategoryId,
  ClassificationResult,
  CustomDomainRule,
  TabGroupPlan,
  TabItem,
} from '../types/models.ts';

export const CATEGORIES: readonly CategoryDefinition[] = [
  {
    id: 'ai-research',
    label: 'AI & Research',
    shortLabel: 'AI',
    color: 'purple',
    accentHex: '#a855f7',
    description: 'LLMs, research papers, datasets, prompts, and AI tools',
  },
  {
    id: 'code-dev',
    label: 'Code & Dev',
    shortLabel: 'Dev',
    color: 'blue',
    accentHex: '#38bdf8',
    description: 'Repositories, packages, cloud infra, CI/CD, and localhost',
  },
  {
    id: 'docs-reading',
    label: 'Docs & Reading',
    shortLabel: 'Docs',
    color: 'cyan',
    accentHex: '#22d3ee',
    description: 'API references, wikis, technical blogs, and knowledge bases',
  },
  {
    id: 'comms',
    label: 'Comms',
    shortLabel: 'Comms',
    color: 'green',
    accentHex: '#34d399',
    description: 'Email, chat, calendars, video calls, and social feeds',
  },
  {
    id: 'media',
    label: 'Media',
    shortLabel: 'Media',
    color: 'pink',
    accentHex: '#f472b6',
    description: 'Video, podcasts, music, streaming, and visual inspiration',
  },
  {
    id: 'finance-admin',
    label: 'Finance & Admin',
    shortLabel: 'Finance',
    color: 'yellow',
    accentHex: '#fbbf24',
    description: 'Banking, billing, taxes, cloud consoles, and admin portals',
  },
  {
    id: 'shopping',
    label: 'Shopping',
    shortLabel: 'Shop',
    color: 'orange',
    accentHex: '#fb923c',
    description: 'Online stores, marketplaces, orders, and travel bookings',
  },
  {
    id: 'other',
    label: 'Other',
    shortLabel: 'Other',
    color: 'grey',
    accentHex: '#94a3b8',
    description: 'Uncategorized pages and browser system tabs',
  },
] as const;

export const CATEGORY_MAP: Readonly<Record<CategoryId, CategoryDefinition>> = Object.freeze(
  CATEGORIES.reduce(
    (acc, category) => {
      acc[category.id] = category;
      return acc;
    },
    {} as Record<CategoryId, CategoryDefinition>,
  ),
);

const DOMAIN_RULES: Readonly<Record<Exclude<CategoryId, 'other'>, readonly string[]>> = {
  'ai-research': [
    'openai.com',
    'chatgpt.com',
    'claude.ai',
    'anthropic.com',
    'perplexity.ai',
    'huggingface.co',
    'arxiv.org',
    'scholar.google.com',
    'kaggle.com',
    'openrouter.ai',
    'ollama.com',
    'deepmind.google',
    'gemini.google.com',
    'aistudio.google.com',
    'notebooklm.google.com',
    'cursor.com',
    'lmarena.ai',
    'paperswithcode.com',
    'semanticscholar.org',
    'wandb.ai',
    'replicate.com',
    'groq.com',
    'deepseek.com',
    'mistral.ai',
    'together.ai',
    'cohere.com',
    'poe.com',
    'midjourney.com',
  ],
  'code-dev': [
    'github.com',
    'gist.github.com',
    'gitlab.com',
    'bitbucket.org',
    'stackoverflow.com',
    'stackexchange.com',
    'npmjs.com',
    'pypi.org',
    'crates.io',
    'pkg.go.dev',
    'packagist.org',
    'rubygems.org',
    'nuget.org',
    'vercel.com',
    'netlify.com',
    'cloudflare.com',
    'supabase.com',
    'firebase.google.com',
    'docker.com',
    'kubernetes.io',
    'codepen.io',
    'codesandbox.io',
    'stackblitz.com',
    'replit.com',
    'linear.app',
    'atlassian.net',
    'sentry.io',
    'datadoghq.com',
    'grafana.com',
    'postman.com',
    'swagger.io',
    'regex101.com',
    'caniuse.com',
    'typescriptlang.org',
    'nodejs.org',
    'rust-lang.org',
    'go.dev',
    'python.org',
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
  ],
  'docs-reading': [
    'developer.mozilla.org',
    'wikipedia.org',
    'notion.so',
    'notion.site',
    'obsidian.md',
    'medium.com',
    'substack.com',
    'dev.to',
    'hashnode.com',
    'news.ycombinator.com',
    'lobste.rs',
    'readthedocs.io',
    'readthedocs.org',
    'gitbook.io',
    'rfc-editor.org',
    'w3.org',
    'web.dev',
    'martinfowler.com',
    'paulgraham.com',
    'archive.org',
    'goodreads.com',
    'smashingmagazine.com',
    'css-tricks.com',
    'infoq.com',
    'lwn.net',
  ],
  comms: [
    'mail.google.com',
    'gmail.com',
    'outlook.live.com',
    'outlook.office.com',
    'proton.me',
    'protonmail.com',
    'fastmail.com',
    'slack.com',
    'discord.com',
    'web.telegram.org',
    't.me',
    'teams.microsoft.com',
    'zoom.us',
    'meet.google.com',
    'calendar.google.com',
    'whatsapp.com',
    'signal.org',
    'x.com',
    'twitter.com',
    'linkedin.com',
    'bsky.app',
    'threads.net',
    'mastodon.social',
    'reddit.com',
  ],
  media: [
    'youtube.com',
    'youtu.be',
    'twitch.tv',
    'spotify.com',
    'music.youtube.com',
    'music.apple.com',
    'soundcloud.com',
    'netflix.com',
    'vimeo.com',
    'podcasts.apple.com',
    'overcast.fm',
    'bandcamp.com',
    'figma.com',
    'dribbble.com',
    'behance.net',
    'pinterest.com',
    'unsplash.com',
    'imdb.com',
    'letterboxd.com',
    'tiktok.com',
    'instagram.com',
  ],
  'finance-admin': [
    'stripe.com',
    'paypal.com',
    'wise.com',
    'revolut.com',
    'coinbase.com',
    'binance.com',
    'kraken.com',
    'tradingview.com',
    'finance.yahoo.com',
    'irs.gov',
    'gov.uk',
    'console.aws.amazon.com',
    'console.cloud.google.com',
    'portal.azure.com',
    'chase.com',
    'bankofamerica.com',
    'mercury.com',
    'brex.com',
    'gusto.com',
    'quickbooks.intuit.com',
    'xero.com',
    'mint.intuit.com',
  ],
  shopping: [
    'amazon.com',
    'amazon.co.uk',
    'amazon.de',
    'amazon.ca',
    'amazon.jp',
    'ebay.com',
    'aliexpress.com',
    'etsy.com',
    'walmart.com',
    'target.com',
    'bestbuy.com',
    'ikea.com',
    'newegg.com',
    'shopify.com',
    'ozon.ru',
    'wildberries.ru',
    'booking.com',
    'airbnb.com',
    'expedia.com',
    'skyscanner.com',
    'steampowered.com',
  ],
};

interface HostPrefixRule {
  prefix: string;
  category: Exclude<CategoryId, 'other'>;
}

const HOST_PREFIX_RULES: readonly HostPrefixRule[] = [
  { prefix: 'docs.', category: 'docs-reading' },
  { prefix: 'wiki.', category: 'docs-reading' },
  { prefix: 'blog.', category: 'docs-reading' },
  { prefix: 'guide.', category: 'docs-reading' },
  { prefix: 'developer.', category: 'docs-reading' },
  { prefix: 'developers.', category: 'docs-reading' },
  { prefix: 'api.', category: 'code-dev' },
  { prefix: 'git.', category: 'code-dev' },
  { prefix: 'ci.', category: 'code-dev' },
  { prefix: 'mail.', category: 'comms' },
  { prefix: 'chat.', category: 'comms' },
  { prefix: 'meet.', category: 'comms' },
  { prefix: 'billing.', category: 'finance-admin' },
  { prefix: 'pay.', category: 'finance-admin' },
  { prefix: 'bank.', category: 'finance-admin' },
  { prefix: 'admin.', category: 'finance-admin' },
  { prefix: 'console.', category: 'finance-admin' },
  { prefix: 'shop.', category: 'shopping' },
  { prefix: 'store.', category: 'shopping' },
  { prefix: 'ai.', category: 'ai-research' },
];

interface KeywordEntry {
  term: string;
  weight: number;
}

const KEYWORD_RULES: Readonly<Record<Exclude<CategoryId, 'other'>, readonly KeywordEntry[]>> = {
  'ai-research': [
    { term: 'llm', weight: 3 },
    { term: 'gpt', weight: 2 },
    { term: 'claude', weight: 2 },
    { term: 'gemini', weight: 2 },
    { term: 'transformer', weight: 3 },
    { term: 'prompt engineering', weight: 4 },
    { term: 'benchmark', weight: 2 },
    { term: 'arxiv', weight: 4 },
    { term: 'neural network', weight: 4 },
    { term: 'machine learning', weight: 3 },
    { term: 'fine-tuning', weight: 3 },
    { term: 'embeddings', weight: 3 },
    { term: 'inference', weight: 2 },
    { term: 'ai agent', weight: 3 },
    { term: 'mcp server', weight: 3 },
    { term: 'research paper', weight: 3 },
  ],
  'code-dev': [
    { term: 'pull request', weight: 4 },
    { term: 'repository', weight: 3 },
    { term: 'typescript', weight: 3 },
    { term: 'javascript', weight: 2 },
    { term: 'golang', weight: 3 },
    { term: 'rustlang', weight: 3 },
    { term: 'kubernetes', weight: 3 },
    { term: 'docker', weight: 2 },
    { term: 'ci/cd', weight: 3 },
    { term: 'stack trace', weight: 3 },
    { term: 'debugger', weight: 2 },
    { term: 'localhost', weight: 4 },
    { term: 'graphql', weight: 2 },
    { term: 'api key', weight: 2 },
    { term: 'commit', weight: 2 },
    { term: 'changelog', weight: 1 },
  ],
  'docs-reading': [
    { term: 'documentation', weight: 4 },
    { term: 'api reference', weight: 4 },
    { term: 'getting started', weight: 3 },
    { term: 'handbook', weight: 3 },
    { term: 'specification', weight: 3 },
    { term: 'tutorial', weight: 2 },
    { term: 'guide', weight: 2 },
    { term: 'manual', weight: 2 },
    { term: 'wiki', weight: 2 },
    { term: 'release notes', weight: 2 },
    { term: 'rfc ', weight: 3 },
    { term: 'article', weight: 1 },
  ],
  comms: [
    { term: 'inbox', weight: 3 },
    { term: 'unread', weight: 2 },
    { term: 'direct message', weight: 3 },
    { term: 'meeting', weight: 2 },
    { term: 'calendar', weight: 3 },
    { term: 'video call', weight: 3 },
    { term: 'messages', weight: 2 },
    { term: 'thread', weight: 1 },
  ],
  media: [
    { term: 'podcast', weight: 3 },
    { term: 'playlist', weight: 3 },
    { term: 'livestream', weight: 3 },
    { term: 'episode', weight: 2 },
    { term: 'trailer', weight: 2 },
    { term: 'official video', weight: 3 },
    { term: 'soundtrack', weight: 3 },
    { term: 'watch online', weight: 3 },
  ],
  'finance-admin': [
    { term: 'invoice', weight: 4 },
    { term: 'billing', weight: 4 },
    { term: 'tax return', weight: 4 },
    { term: 'banking', weight: 3 },
    { term: 'payroll', weight: 4 },
    { term: 'subscription', weight: 2 },
    { term: 'statement', weight: 2 },
    { term: 'portfolio', weight: 2 },
    { term: 'payment method', weight: 3 },
    { term: 'dashboard', weight: 1 },
  ],
  shopping: [
    { term: 'shopping cart', weight: 4 },
    { term: 'checkout', weight: 4 },
    { term: 'add to cart', weight: 4 },
    { term: 'free shipping', weight: 3 },
    { term: 'order tracking', weight: 3 },
    { term: 'wishlist', weight: 3 },
    { term: 'buy now', weight: 3 },
    { term: 'marketplace', weight: 2 },
  ],
};

const SPECIAL_SCHEMES = new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'brave:',
  'about:',
  'devtools:',
  'view-source:',
  'data:',
]);

export interface GroupTabsOptions {
  skipPinned?: boolean;
  skipInternal?: boolean;
  minGroupSize?: number;
}

export function isInternalBrowserUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return SPECIAL_SCHEMES.has(parsed.protocol);
  } catch {
    return true;
  }
}

export function extractHostname(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const cleanHost = hostname.toLowerCase();
  const cleanDomain = domain.toLowerCase().replace(/^www\./, '');
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

/**
 * Matches a user-supplied custom rule pattern against hostname + pathname.
 * Supported formats:
 * - "example.com" (exact host or subdomain)
 * - "*.corp.internal" (wildcard subdomain or exact suffix)
 * - "github.com/myorg" (host + path prefix)
 */
export function matchesCustomRule(url: URL, rawPattern: string): boolean {
  const cleaned = rawPattern
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');

  if (!cleaned) return false;

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const fullPath = `${host}${url.pathname.toLowerCase()}`;

  if (cleaned.includes('/')) {
    const normalizedPattern = cleaned.replace(/^www\./, '');
    return (
      fullPath === normalizedPattern || fullPath.startsWith(`${normalizedPattern}/`)
    );
  }

  if (cleaned.startsWith('*.')) {
    const suffix = cleaned.slice(2);
    return host === suffix || host.endsWith(`.${suffix}`);
  }

  return hostMatchesDomain(host, cleaned);
}

function matchWordOrPhrase(haystack: string, needle: string): boolean {
  if (needle.includes(' ') || needle.includes('/') || needle.includes('-')) {
    return haystack.includes(needle);
  }
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
  return regex.test(haystack);
}

export function classifyTab(
  tab: TabItem,
  customRules: readonly CustomDomainRule[] = [],
): ClassificationResult {
  const rawUrl = (tab.url || '').trim();
  if (!rawUrl) {
    return {
      tab,
      category: 'other',
      confidence: 0.2,
      reason: 'Empty URL',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      tab,
      category: 'other',
      confidence: 0.2,
      reason: 'Invalid URL',
    };
  }

  if (SPECIAL_SCHEMES.has(parsed.protocol)) {
    return {
      tab,
      category: 'other',
      confidence: 0.9,
      reason: `Browser internal page (${parsed.protocol})`,
    };
  }

  // 1. Custom domain/path rules always take highest precedence.
  for (const rule of customRules) {
    if (matchesCustomRule(parsed, rule.pattern)) {
      return {
        tab,
        category: rule.category,
        confidence: 1.0,
        reason: `Matched custom rule "${rule.pattern}"`,
        matchedRule: rule.pattern,
      };
    }
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // 2. Exact / suffix curated domain table.
  // Check more specific multi-segment domains first (e.g. console.aws.amazon.com before amazon.com).
  let bestDomainMatch: { category: Exclude<CategoryId, 'other'>; domain: string } | null = null;
  for (const [category, domains] of Object.entries(DOMAIN_RULES) as Array<
    [Exclude<CategoryId, 'other'>, readonly string[]]
  >) {
    for (const domain of domains) {
      if (hostMatchesDomain(hostname, domain)) {
        if (!bestDomainMatch || domain.length > bestDomainMatch.domain.length) {
          bestDomainMatch = { category, domain };
        }
      }
    }
  }

  if (bestDomainMatch) {
    return {
      tab,
      category: bestDomainMatch.category,
      confidence: 0.95,
      reason: `Domain match (${bestDomainMatch.domain})`,
      matchedRule: bestDomainMatch.domain,
    };
  }

  // 3. Subdomain prefix heuristics (docs.*, billing.*, shop.*, etc.).
  for (const prefixRule of HOST_PREFIX_RULES) {
    if (hostname.startsWith(prefixRule.prefix)) {
      return {
        tab,
        category: prefixRule.category,
        confidence: 0.82,
        reason: `Subdomain prefix (${prefixRule.prefix}*)`,
        matchedRule: `${prefixRule.prefix}*`,
      };
    }
  }

  // 4. Local weighted keyword classification over title + URL path.
  const searchCorpus = `${tab.title || ''} ${parsed.pathname} ${parsed.hostname}`.toLowerCase();
  let bestCategory: CategoryId = 'other';
  let bestScore = 0;
  let bestTerms: string[] = [];

  for (const [category, entries] of Object.entries(KEYWORD_RULES) as Array<
    [Exclude<CategoryId, 'other'>, readonly KeywordEntry[]]
  >) {
    let score = 0;
    const matchedTerms: string[] = [];
    for (const entry of entries) {
      if (matchWordOrPhrase(searchCorpus, entry.term)) {
        score += entry.weight;
        matchedTerms.push(entry.term.trim());
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = category;
      bestTerms = matchedTerms;
    }
  }

  if (bestScore >= 2 && bestCategory !== 'other') {
    const confidence = Math.min(0.88, 0.52 + bestScore * 0.08);
    return {
      tab,
      category: bestCategory,
      confidence: Number(confidence.toFixed(2)),
      reason: `Keywords matched: ${bestTerms.slice(0, 3).join(', ')}`,
    };
  }

  return {
    tab,
    category: 'other',
    confidence: 0.4,
    reason: 'Default fallback category',
  };
}

export function classifyTabs(
  tabs: readonly TabItem[],
  customRules: readonly CustomDomainRule[] = [],
): ClassificationResult[] {
  return tabs.map((tab) => classifyTab(tab, customRules));
}

export function groupTabsByCategory(
  tabs: readonly TabItem[],
  customRules: readonly CustomDomainRule[] = [],
  options: GroupTabsOptions = {},
): TabGroupPlan[] {
  const { skipPinned = false, skipInternal = false, minGroupSize = 1 } = options;

  const filtered = tabs.filter((tab) => {
    if (skipPinned && tab.pinned) return false;
    if (skipInternal && isInternalBrowserUrl(tab.url)) return false;
    return true;
  });

  const classified = classifyTabs(filtered, customRules);
  const buckets = new Map<CategoryId, ClassificationResult[]>();

  for (const item of classified) {
    const list = buckets.get(item.category);
    if (list) {
      list.push(item);
    } else {
      buckets.set(item.category, [item]);
    }
  }

  const plans: TabGroupPlan[] = [];
  for (const def of CATEGORIES) {
    const items = buckets.get(def.id);
    if (items && items.length >= minGroupSize) {
      plans.push({
        category: def.id,
        label: def.label,
        color: def.color,
        accentHex: def.accentHex,
        tabs: items,
      });
    }
  }

  return plans;
}
