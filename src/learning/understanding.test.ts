import { describe, expect, it } from 'vitest';
import type { CardOutcome, Topic, TopicProgress } from '../../shared/types';
import { applyOutcome } from './levels';
import { learned, mixUps } from './understanding';

const topic = {
  id: 't',
  title: 'T',
  level: 'university',
  createdAt: 0,
  concepts: [
    { id: 'a', name: 'Sorting', summary: '', prerequisites: [], misconceptions: [] },
    { id: 'b', name: 'Binary search', summary: '', prerequisites: [], misconceptions: [] },
  ],
} as unknown as Topic;
const fresh = (): TopicProgress => ({ stage: 1, memory: {}, nextHand: null, clockOffsetDays: 0 });
const out = (conceptId: string, depth_score: number, at: number, extra: Partial<CardOutcome> = {}) =>
  ({ conceptId, level: 'recall', depth_score, at, keyPointsCovered: 0, keyPointsTotal: 0, missingKeyPoints: [], misconception: null, ...extra }) as CardOutcome;

describe('what Rosy understands', () => {
  it('starts with nothing learned and no mix-ups', () => {
    const p = fresh();
    expect(learned(p.memory.a)).toBe(0);
    expect(mixUps(topic, p)).toEqual([]);
  });

  it('fills a quarter of the bar per level, part-way for a card that did not pass yet', () => {
    let p = applyOutcome(fresh(), topic, out('a', 1, 0)); // half of a pass
    expect(learned(p.memory.a)).toBeCloseTo(0.25 * 0.25);
    p = applyOutcome(p, topic, out('a', 2, 1)); // one pass of two
    expect(learned(p.memory.a)).toBeCloseTo(0.125);
    p = applyOutcome(p, topic, out('a', 3, 2)); // two passes: Recall done, on to Explain
    expect(p.memory.a.level).toBe('explain');
    expect(learned(p.memory.a)).toBeCloseTo(0.25);
  });

  it('lists every wrong belief she holds, newest first, until a later card clears it', () => {
    let p = applyOutcome(fresh(), topic, out('b', 1, 0, { misconception: 'thinks binary search works on an unsorted list' }));
    p = applyOutcome(p, topic, out('a', 1, 10, { misconception: 'All sorting algorithms take about the same time.' }));
    expect(mixUps(topic, p)).toEqual([
      { conceptId: 'a', conceptName: 'Sorting', belief: 'all sorting algorithms take about the same time' },
      { conceptId: 'b', conceptName: 'Binary search', belief: 'binary search works on an unsorted list' },
    ]);
    p = applyOutcome(p, topic, out('b', 2, 20)); // corrected
    expect(mixUps(topic, p).map((m) => m.conceptId)).toEqual(['a']);
  });
});
