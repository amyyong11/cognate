// Spaced repetition per card: a card the student struggled with comes back, sooner and more
// often the more they struggle with it, until they've explained it well twice in a row.
// (The memory model in memory.ts does the same per idea; this catches the specific questions
// that trip a student up, which an idea-level score averages away.)
import type { Card, CardOutcome, PracticeRecord, TopicProgress } from '../../shared/types';
import { PASS_SCORE, PRACTICE } from './config';

const MIN = 60_000;
const DAY = 86_400_000;

/**
 * Update the card's record with this outcome. Only cards the student has struggled with are
 * kept: a card passed first time never needs asking again on its own.
 */
export function recordPractice(
  practice: Record<string, PracticeRecord> = {},
  card: Card,
  outcome: CardOutcome,
): Record<string, PracticeRecord> {
  const prev = practice[card.id];
  const struggled = outcome.depth_score < PASS_SCORE;
  if (!prev && !struggled) return practice;

  const attempts = (prev?.attempts ?? 0) + 1;
  const struggles = (prev?.struggles ?? 0) + (struggled ? 1 : 0);
  const streak = struggled ? 0 : (prev?.streak ?? 0) + 1;
  const dueAt = struggled
    ? outcome.at + PRACTICE.retryMinutes[Math.min(outcome.depth_score, PRACTICE.retryMinutes.length - 1)] * MIN
    : streak >= PRACTICE.recoverAfter
      ? null // recovered: the idea's own reviews take over from here
      : outcome.at + PRACTICE.confirmDays * 2 ** (streak - 1) * DAY;

  const { kind: _k, reason: _r, ...rest } = card; // a retry deals it with its own kind and reason
  return {
    ...practice,
    [card.id]: {
      card: { ...rest, kind: 'retry' },
      attempts,
      struggles,
      streak,
      lastScore: outcome.depth_score,
      lastAt: outcome.at,
      dueAt,
    },
  };
}

/** How hard a card has been: the share of attempts that didn't pass. */
export const struggleRate = (r: PracticeRecord) => r.struggles / r.attempts;

/** Struggled cards due again now, hardest first (then the longest overdue). */
export function dueRetries(progress: TopicProgress, now: number, skipCardId?: string): PracticeRecord[] {
  return Object.values(progress.practice ?? {})
    .filter((r) => r.dueAt !== null && r.dueAt <= now && r.card.id !== skipCardId)
    .sort((a, b) => struggleRate(b) - struggleRate(a) || b.struggles - a.struggles || a.dueAt! - b.dueAt!);
}

/** Cards still being practised (not yet recovered), hardest first: for the stats page. */
export function toughestCards(progress: TopicProgress): PracticeRecord[] {
  return Object.values(progress.practice ?? {})
    .filter((r) => r.dueAt !== null)
    .sort((a, b) => struggleRate(b) - struggleRate(a) || b.struggles - a.struggles);
}
