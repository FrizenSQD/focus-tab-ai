import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBlockRules,
  clampFocusMinutes,
  completeFocusSession,
  createEmptyFocusStats,
  DNR_RULE_ID_BASE,
  formatBadgeText,
  formatCountdown,
  getRemainingMs,
  normalizeDomainPattern,
  pauseFocusSession,
  recordCompletedSession,
  resumeFocusSession,
  startFocusSession,
  stopFocusSession,
} from '../src/core/focus.ts';

describe('focus: Pomodoro timer engine, DNR rule generator, and streak stats', () => {
  it('normalizes pasted URLs, wildcards, and rejects invalid domain patterns', () => {
    assert.equal(normalizeDomainPattern('https://www.YouTube.com/watch?v=123'), 'youtube.com');
    assert.equal(normalizeDomainPattern('*.reddit.com/r/typescript'), 'reddit.com');
    assert.equal(normalizeDomainPattern('  X.COM  '), 'x.com');
    assert.equal(normalizeDomainPattern('localhost'), null);
    assert.equal(normalizeDomainPattern('not a domain'), null);
    assert.equal(normalizeDomainPattern(''), null);
  });

  it('builds valid Manifest V3 declarativeNetRequest block rules with unique IDs', () => {
    const rules = buildBlockRules([
      'https://www.youtube.com/feed',
      'youtube.com',
      '*.reddit.com',
      'invalid-entry',
      'x.com',
    ]);

    assert.equal(rules.length, 3);
    assert.deepEqual(
      rules.map((r) => r.id),
      [DNR_RULE_ID_BASE, DNR_RULE_ID_BASE + 1, DNR_RULE_ID_BASE + 2],
    );
    assert.deepEqual(
      rules.map((r) => r.condition.urlFilter),
      ['||youtube.com^', '||reddit.com^', '||x.com^'],
    );
    for (const rule of rules) {
      assert.equal(rule.action.type, 'block');
      assert.deepEqual(rule.condition.resourceTypes, ['main_frame', 'sub_frame']);
    }
  });

  it('transitions cleanly through start -> pause -> resume -> complete/stop', () => {
    const t0 = 1_700_000_000_000;
    const started = startFocusSession({
      durationMinutes: 25,
      label: 'Code Review',
      blockedDomains: ['reddit.com', 'x.com'],
      now: t0,
    });

    assert.equal(started.active, true);
    assert.equal(started.status, 'running');
    assert.equal(getRemainingMs(started, t0 + 10 * 60_000), 15 * 60_000);

    const paused = pauseFocusSession(started, t0 + 10 * 60_000);
    assert.equal(paused.active, false);
    assert.equal(paused.status, 'paused');
    assert.equal(paused.remainingMs, 15 * 60_000);

    const resumed = resumeFocusSession(paused, t0 + 15 * 60_000);
    assert.equal(resumed.active, true);
    assert.equal(resumed.status, 'running');
    assert.equal(resumed.endsAt, t0 + 30 * 60_000);

    const completed = completeFocusSession(resumed);
    assert.equal(completed.active, false);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.remainingMs, 0);

    const stopped = stopFocusSession(resumed);
    assert.equal(stopped.active, false);
    assert.equal(stopped.status, 'idle');
  });

  it('formats countdown strings and compact Chrome action badge text (<= 4 chars)', () => {
    assert.equal(formatCountdown(25 * 60_000), '25:00');
    assert.equal(formatCountdown(61_000), '01:01');
    assert.equal(formatCountdown(90 * 60_000), '1:30:00');

    assert.equal(formatBadgeText(25 * 60_000), '25m');
    assert.equal(formatBadgeText(42_000), '42s');
    assert.equal(formatBadgeText(120 * 60_000), '2h');
    assert.equal(formatBadgeText(0), '');
    assert.ok(formatBadgeText(25 * 60_000).length <= 4);
  });

  it('tracks multi-day focus streaks, daily history, and streak resets accurately', () => {
    let stats = createEmptyFocusStats();

    // Day 1: two sessions
    stats = recordCompletedSession(stats, 25, new Date('2026-04-10T09:00:00Z'));
    stats = recordCompletedSession(stats, 50, new Date('2026-04-10T14:00:00Z'));
    assert.equal(stats.totalSessions, 2);
    assert.equal(stats.totalFocusMinutes, 75);
    assert.equal(stats.currentStreakDays, 1);
    assert.equal(stats.history.length, 1);
    assert.equal(stats.history[0]!.minutes, 75);

    // Day 2: consecutive day increments streak to 2
    stats = recordCompletedSession(stats, 25, new Date('2026-04-11T10:00:00Z'));
    assert.equal(stats.currentStreakDays, 2);
    assert.equal(stats.longestStreakDays, 2);

    // Day 5: gap > 1 day resets current streak to 1 but keeps longestStreakDays = 2
    stats = recordCompletedSession(stats, 25, new Date('2026-04-14T10:00:00Z'));
    assert.equal(stats.currentStreakDays, 1);
    assert.equal(stats.longestStreakDays, 2);
    assert.equal(stats.totalSessions, 4);
    assert.equal(stats.totalFocusMinutes, 125);
  });

  it('clamps invalid or out-of-range focus durations safely', () => {
    assert.equal(clampFocusMinutes(0), 1);
    assert.equal(clampFocusMinutes(-10), 1);
    assert.equal(clampFocusMinutes(500), 240);
    assert.equal(clampFocusMinutes(Number.NaN), 25);
    assert.equal(clampFocusMinutes(24.6), 25);
  });
});
