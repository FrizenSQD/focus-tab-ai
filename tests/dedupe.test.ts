import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTrackingUrl,
  findDuplicateTabs,
  normalizeUrl,
} from '../src/core/dedupe.ts';
import type { TabItem } from '../src/types/models.ts';

describe('dedupe: URL normalization, tracker stripping, and duplicate detection', () => {
  it('strips UTM, click-id, and domain-specific tracking query parameters', () => {
    const res = normalizeUrl(
      'https://example.com/blog/post/?utm_source=newsletter&utm_medium=email&fbclid=IwAR123&gclid=xyz&page=2',
    );
    assert.equal(res.normalizedUrl, 'https://example.com/blog/post?page=2');
    assert.equal(res.changed, true);
    assert.deepEqual(res.removedParams.sort(), ['fbclid', 'gclid', 'utm_medium', 'utm_source']);

    const yt = normalizeUrl('https://www.youtube.com/watch?v=abc123&si=trackToken&feature=shared');
    assert.equal(yt.normalizedUrl, 'https://youtube.com/watch?v=abc123');
    assert.deepEqual(yt.removedParams.sort(), ['feature', 'si']);
  });

  it('canonicalizes host case, www prefix, default ports, trailing slashes, and query order', () => {
    const a = normalizeUrl('HTTPS://WWW.Example.COM:443/docs/api/?b=2&a=1#intro', { stripHash: true });
    const b = normalizeUrl('https://example.com/docs/api?a=1&b=2');
    assert.equal(a.normalizedUrl, 'https://example.com/docs/api?a=1&b=2');
    assert.equal(a.normalizedUrl, b.normalizedUrl);

    const rootA = normalizeUrl('https://example.com/');
    const rootB = normalizeUrl('https://example.com');
    assert.equal(rootA.normalizedUrl, rootB.normalizedUrl);
  });

  it('preserves hash fragments by default and only strips non-SPA anchors when stripHash is true', () => {
    const spa = normalizeUrl('https://app.example.com/#/projects/42?utm_source=x');
    assert.equal(spa.normalizedUrl, 'https://app.example.com#/projects/42?utm_source=x');

    const anchorDefault = normalizeUrl('https://docs.example.com/guide#installation');
    assert.equal(anchorDefault.normalizedUrl, 'https://docs.example.com/guide#installation');

    const anchorStripped = normalizeUrl('https://docs.example.com/guide#installation', { stripHash: true });
    assert.equal(anchorStripped.normalizedUrl, 'https://docs.example.com/guide');
  });

  it('does not treat tabs with different hash fragments (#inbox vs #drafts) as duplicates by default', () => {
    const tabs: TabItem[] = [
      { id: 1, index: 0, title: 'Mail - Inbox', url: 'https://mail.example.com/app#inbox' },
      { id: 2, index: 1, title: 'Mail - Drafts', url: 'https://mail.example.com/app#drafts' },
      { id: 3, index: 2, title: 'Mail - Inbox (dup)', url: 'https://mail.example.com/app#inbox' },
    ];

    const report = findDuplicateTabs(tabs);
    assert.equal(report.totalDuplicates, 1);
    assert.equal(report.groups.length, 1);
    assert.equal(report.groups[0].canonicalUrl, 'https://mail.example.com/app#inbox');
    assert.deepEqual(report.duplicateTabIds, [3]);
  });

  it('cleanTrackingUrl removes trackers without altering www, hash, or param order', () => {
    const cleaned = cleanTrackingUrl(
      'https://www.example.com/article/?z=9&utm_campaign=launch&a=1#comments',
    );
    assert.equal(cleaned.normalizedUrl, 'https://www.example.com/article/?z=9&a=1#comments');
    assert.deepEqual(cleaned.removedParams, ['utm_campaign']);
  });

  it('detects exact and canonical duplicates while prioritizing pinned > active > leftmost', () => {
    const tabs: TabItem[] = [
      { id: 10, index: 0, title: 'Docs', url: 'https://example.com/docs/?utm_source=hn' },
      { id: 11, index: 1, title: 'Docs Pinned', url: 'https://www.example.com/docs', pinned: true },
      { id: 12, index: 2, title: 'GitHub', url: 'https://github.com/org/repo' },
      { id: 13, index: 3, title: 'GitHub Active', url: 'https://github.com/org/repo', active: true },
      { id: 14, index: 4, title: 'Unique', url: 'https://openai.com' },
    ];

    const report = findDuplicateTabs(tabs);
    assert.equal(report.totalScanned, 5);
    assert.equal(report.totalDuplicates, 2);
    assert.equal(report.groups.length, 2);

    const docsGroup = report.groups.find((g) => g.canonicalUrl === 'https://example.com/docs');
    assert.ok(docsGroup);
    assert.equal(docsGroup.matchType, 'canonical');
    assert.equal(docsGroup.keep.id, 11); // pinned wins

    const ghGroup = report.groups.find((g) => g.canonicalUrl === 'https://github.com/org/repo');
    assert.ok(ghGroup);
    assert.equal(ghGroup.matchType, 'exact');
    assert.equal(ghGroup.keep.id, 13); // active wins

    assert.deepEqual(report.duplicateTabIds.sort((a, b) => a - b), [10, 12]);
  });

  it('safely ignores internal browser schemes and malformed URLs', () => {
    const special = normalizeUrl('chrome://settings/privacy');
    assert.equal(special.isSpecialScheme, true);
    assert.equal(special.changed, false);

    const report = findDuplicateTabs([
      { id: 1, index: 0, title: 'New Tab', url: 'chrome://newtab/' },
      { id: 2, index: 1, title: 'New Tab', url: 'chrome://newtab/' },
      { id: 3, index: 2, title: 'Broken', url: 'not-a-valid-url' },
    ]);
    assert.equal(report.totalScanned, 0);
    assert.equal(report.totalDuplicates, 0);
  });
});
