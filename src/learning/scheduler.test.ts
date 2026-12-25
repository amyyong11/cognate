import { describe, expect, it } from 'vitest';
import type { Card, CardOutcome, Level, Topic, TopicProgress } from '../../shared/types';
import { HAND } from './config';
import { handIsStale } from './hand';
import { applyOutcome } from './levels';
import { pickSlots } from './scheduler';

const DAY = 86_400_000;
const topic = {
  id: 't',
  title: 'T',
  level: 'high',
  createdAt: 0,
  concepts: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase(), summary: '', prerequisites: [], misconceptions: [] })),
} as unknown as Topic;
const fresh = (): TopicProgress => ({ stage: 1, memory: {}, nextHand: null, clockOffsetDays: 0 });
const out = (conceptId: string, depth_score: number, at: number, level: Level = 'recall') =>
  ({ conceptId, level, depth_score, at, kind: 'learn', prompt: `${conceptId}@${at}`, keyPointsCovered: 3, keyPointsTotal: 3, missingKeyPoints: [], misconception: null }) as unknown as CardOutcome;

/** Taught `a` well (stability 1 day) and `b` very well twice (stability 2.5 days), both at t = 0. */
function taught(): TopicProgress {
  let p = fresh();
  p = applyOutcome(p, topic, out('a', 3, 0));
  p = applyOutcome(p, topic, out('b', 3, 0));
  p = applyOutcome(p, topic, out('b', 3, 0, 'explain'));
  return p;
}
const reviews = (p: TopicProgress, now: number) => pickSlots(topic, p, now).filter((s) => s.kind === 'review');

describe('spaced-repetition dealing', () => {
  it('deals no reviews before anything has faded', () => {
    expect(reviews(taught(), 0.1 * DAY)).toEqual([]);
    expect(pickSlots(topic, fresh(), 0)).toHaveLength(HAND.size);
  });

  it('deals a review once recall drops below the threshold, at the deepest level passed', () => {
    const p = taught();
    // a (S = 1 day) is due after ln(1/0.85) ≈ 0.16 days; b (S = 2.5) after ≈ 0.41 days.
    expect(reviews(p, 0.2 * DAY).map((s) => s.conceptId)).toEqual(['a']);
    const both = reviews(p, 1 * DAY);
    expect(both.map((s) => s.conceptId)).toEqual(['a', 'b']); // most faded first
    expect(both[1].level).toBe('explain');
    expect(both[0].reason).toMatch(/recall down to \d+%/);
  });

  it('caps reviews per hand, keeps the hand full and never repeats an idea', () => {
    let p = fresh();
    for (const id of ['a', 'b', 'c', 'd']) p = applyOutcome(p, topic, out(id, 2, 0));
    const slots = pickSlots(topic, p, 5 * DAY);
    expect(slots).toHaveLength(HAND.size);
    expect(slots.filter((s) => s.kind === 'review')).toHaveLength(HAND.maxReview);
    const ids = slots.filter((s) => s.kind !== 'stretch').map((s) => s.conceptId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a review that goes well pushes the next one further out', () => {
    let p = taught();
    p = applyOutcome(p, topic, out('a', 3, 1 * DAY)); // reviewed a: S 1 → 2.5 days
    expect(reviews(p, 1.2 * DAY).map((s) => s.conceptId)).toEqual(['b']);
    expect(reviews(p, 1.5 * DAY).map((s) => s.conceptId)).toContain('a');
  });

  it('a saved hand goes stale when the reviews due change', () => {
    const t0 = Date.now();
    let p = fresh();
    p = applyOutcome(p, topic, out('a', 3, t0));
    p = applyOutcome(p, topic, out('b', 3, t0));
    const asCards = (now: number) =>
      pickSlots(topic, p, now).map((s) => ({ ...s, id: s.conceptId }) as unknown as Card);
    const day = (n: number) => ({ ...p, clockOffsetDays: n });
    const early = asCards(Date.now());
    expect(handIsStale(early, topic, p)).toBe(false);
    expect(handIsStale(early, topic, day(1))).toBe(true); // a and b fell due since it was written
  });
});
