import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTab,
  groupTabsByCategory,
  matchesCustomRule,
} from '../src/core/classifier.ts';
import type { CustomDomainRule, TabItem } from '../src/types/models.ts';

describe('classifier: local domain, keyword, and custom rule tab classification', () => {
  it('classifies well-known domains across all primary categories', () => {
    const cases: Array<[string, string, string]> = [
      ['https://claude.ai/chat/123', 'Claude', 'ai-research'],
      ['https://arxiv.org/abs/2501.00001', 'Attention Paper', 'ai-research'],
      ['https://github.com/FrizenSQD/focus-tab-ai', 'GitHub Repo', 'code-dev'],
      ['http://localhost:3000/dashboard', 'Dev Server', 'code-dev'],
      ['https://developer.mozilla.org/en-US/docs/Web/API', 'MDN Web Docs', 'docs-reading'],
      ['https://mail.google.com/mail/u/0/#inbox', 'Inbox', 'comms'],
      ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Video', 'media'],
      ['https://dashboard.stripe.com/payments', 'Stripe', 'finance-admin'],
      ['https://www.amazon.com/dp/B00012345', 'Product', 'shopping'],
    ];

    for (const [url, title, expected] of cases) {
      const result = classifyTab({ url, title });
      assert.equal(result.category, expected, `Expected ${url} to be ${expected}`);
      assert.ok(result.confidence >= 0.8);
    }
  });

  it('prefers more specific multi-segment domains over parent domains', () => {
    const awsConsole = classifyTab({
      url: 'https://console.aws.amazon.com/ec2/home',
      title: 'EC2 Management Console',
    });
    assert.equal(awsConsole.category, 'finance-admin');

    const amazonStore = classifyTab({
      url: 'https://www.amazon.com/gp/cart/view.html',
      title: 'Amazon Shopping Cart',
    });
    assert.equal(amazonStore.category, 'shopping');
  });

  it('uses subdomain prefix heuristics for unknown hosts', () => {
    assert.equal(
      classifyTab({ url: 'https://docs.my-custom-tool.io/getting-started', title: 'Start' })
        .category,
      'docs-reading',
    );
    assert.equal(
      classifyTab({ url: 'https://billing.acme-cloud.io/invoices', title: 'Portal' }).category,
      'finance-admin',
    );
    assert.equal(
      classifyTab({ url: 'https://shop.independent-roaster.co/beans', title: 'Roaster' }).category,
      'shopping',
    );
  });

  it('falls back to weighted local keyword scoring when domain is unknown', () => {
    const aiPage = classifyTab({
      url: 'https://example.org/research/2026',
      title: 'Comparing LLM embeddings and prompt engineering benchmarks',
    });
    assert.equal(aiPage.category, 'ai-research');
    assert.match(aiPage.reason, /Keywords matched/i);

    const shoppingPage = classifyTab({
      url: 'https://boutique.example.net/bag',
      title: 'Your Shopping Cart — Free Shipping at Checkout',
    });
    assert.equal(shoppingPage.category, 'shopping');
  });

  it('applies custom domain and path rules with highest priority (confidence 1.0)', () => {
    const rules: CustomDomainRule[] = [
      { pattern: '*.corp.internal', category: 'code-dev' },
      { pattern: 'github.com/my-finance-org', category: 'finance-admin' },
      { pattern: 'youtube.com', category: 'ai-research' },
    ];

    assert.equal(matchesCustomRule(new URL('https://ci.corp.internal/runs/4'), '*.corp.internal'), true);

    const corp = classifyTab({ url: 'https://ci.corp.internal/runs/4', title: 'Build' }, rules);
    assert.equal(corp.category, 'code-dev');
    assert.equal(corp.confidence, 1.0);

    const orgRepo = classifyTab(
      { url: 'https://github.com/my-finance-org/ledger', title: 'Ledger' },
      rules,
    );
    assert.equal(orgRepo.category, 'finance-admin');
    assert.equal(orgRepo.confidence, 1.0);

    const ytOverride = classifyTab(
      { url: 'https://www.youtube.com/watch?v=abc', title: 'ML Lecture' },
      rules,
    );
    assert.equal(ytOverride.category, 'ai-research');
  });

  it('groups tabs in canonical category order and respects skipPinned & skipInternal', () => {
    const tabs: TabItem[] = [
      { id: 1, title: 'Extensions', url: 'chrome://extensions', pinned: false },
      { id: 2, title: 'Pinned Mail', url: 'https://mail.google.com', pinned: true },
      { id: 3, title: 'GitHub', url: 'https://github.com/org/repo', pinned: false },
      { id: 4, title: 'Claude', url: 'https://claude.ai', pinned: false },
      { id: 5, title: 'Unknown', url: 'https://random-unlisted-site.example/', pinned: false },
    ];

    const plans = groupTabsByCategory(tabs, [], { skipPinned: true, skipInternal: true });
    assert.deepEqual(
      plans.map((p) => p.category),
      ['ai-research', 'code-dev', 'other'],
    );
    assert.equal(plans[0]!.color, 'purple');
    assert.equal(plans[1]!.color, 'blue');
  });
});
