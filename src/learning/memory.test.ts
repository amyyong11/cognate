import { describe, expect, it } from 'vitest';
import type { CardOutcome, Topic, TopicProgress } from '../../shared/types';
import { applyOutcome, newConceptMemory, nextStageGoal } from './levels';
import { dueAt, dueLabel, isDue, recall } from './memory';

const topic = {
  id: 't',
  title: 'T',
  level: 'high_school',
  createdAt: 0,
  concepts: ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), summary: '', prerequisites: [], misconceptions: [] })),
} as unknown as Topic;
const fresh = (): TopicProgress => ({ stage: 1, memory: {}, nextHand: null, clockOffsetDays: 0 });
const out = (conceptId: string, depth_score: number, at: number) =>
  ({ conceptId, level: 'recall', depth_score, at, keyPointsCovered: 0, keyPointsTotal: 0, missingKeyPoints: [], misconception: null }) as unknown as CardOutcome;

describe('review clock', () => {
  it('starts on the first strong explanation and grows with good reviews', () => {
    let p = applyOutcome(fresh(), topic, out('a', 1, 0));
    expect(p.memory.a.stability).toBeNull();
    p = applyOutcome(p, topic, out('a', 3, 1000));
    expect(p.memory.a.stability).toBe(1);
    expect(p.memory.a.lastReviewed).toBe(1000);
    p = applyOutcome(p, topic, out('a', 3, 2000));
    expect(p.memory.a.stability).toBe(2.5);
  });

  it('is due once recall drops below the threshold', () => {
    const m = { ...newConceptMemory(), stability: 1, lastReviewed: 0 };
    const d = dueAt(m)!;
    expect(recall(m, d)).toBeCloseTo(0.85, 5);
    expect(isDue(m, d - 1)).toBe(false);
    expect(isDue(m, d)).toBe(true);
    expect(dueLabel(d, d)).toBe('Now');
    expect(dueLabel(d + 3 * 3_600_000, d)).toBe('in 3 h');
  });
});

describe('nextStageGoal', () => {
  it('describes the rule without progress, and what is missing with it', () => {
    expect(nextStageGoal(3, topic)).toEqual({ next: 'Juvenile', needs: '3 concepts at Explain · 1 concept at Connect' });
    const p = fresh();
    p.memory.a = { ...newConceptMemory(), level: 'connect' };
    p.memory.b = { ...newConceptMemory(), level: 'explain' };
    expect(nextStageGoal(3, topic, p)).toEqual({ next: 'Juvenile', needs: '2 of 3 concepts at Explain' });
    expect(nextStageGoal(6, topic, p)).toBeNull();
  });
});
