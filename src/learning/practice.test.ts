import { describe, expect, it } from 'vitest';
import type { Card, CardOutcome, Topic, TopicProgress } from '../../shared/types';
import { HAND } from './config';
import { applyOutcome } from './levels';
import { dueRetries, recordPractice, toughestCards } from './practice';
import { pickSlots } from './scheduler';

const MIN = 60_000;
const DAY = 86_400_000;
const topic = {
  id: 't',
  title: 'T',
  level: 'university',
  createdAt: 0,
  concepts: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id.toUpperCase(), summary: '', prerequisites: [], misconceptions: [] })),
} as unknown as Topic;
const fresh = (): TopicProgress => ({ stage: 1, memory: {}, nextHand: null, clockOffsetDays: 0 });
const card = (id: string, conceptId = 'a'): Card =>
  ({ id, conceptId, level: 'recall', kind: 'learn', prompt: `prompt ${id}`, goal: '', anchor: '', keyPoints: [], pipOpening: '', source: 'ai' }) as Card;
const out = (c: Card, depth_score: number, at: number): CardOutcome =>
  ({ cardId: c.id, conceptId: c.conceptId, level: c.level, kind: c.kind, prompt: c.prompt, depth_score, at, keyPointsCovered: 0, keyPointsTotal: 0, missingKeyPoints: [], misconception: null, card: c }) as CardOutcome;

describe('practice: cards the student struggles with', () => {
  it('ignores a card passed first time', () => {
    const c = card('x');
    expect(recordPractice({}, c, out(c, 2, 0))).toEqual({});
  });

  it('asks a struggled card again soon, then a day later once passed, then lets it go', () => {
    const c = card('x');
    let p = recordPractice({}, c, out(c, 0, 0));
    expect(p.x).toMatchObject({ attempts: 1, struggles: 1, streak: 0, dueAt: 5 * MIN });
    p = recordPractice(p, c, out(c, 1, 10 * MIN));
    expect(p.x.dueAt).toBe(25 * MIN);
    p = recordPractice(p, c, out(c, 2, 30 * MIN));
    expect(p.x).toMatchObject({ streak: 1, dueAt: 30 * MIN + DAY });
    p = recordPractice(p, c, out(c, 3, 2 * DAY));
    expect(p.x).toMatchObject({ attempts: 4, struggles: 2, streak: 2, dueAt: null });
    expect(toughestCards({ ...fresh(), practice: p })).toEqual([]);
  });

  it('keeps the card (not the history entry) and deals the hardest due cards first', () => {
    const easy = card('easy', 'a');
    const hard = card('hard', 'b');
    let p = applyOutcome(fresh(), topic, out(easy, 1, 0));
    p = applyOutcome(p, topic, out(easy, 2, MIN));
    p = applyOutcome(p, topic, out(easy, 1, 2 * MIN)); // 2 of 3
    p = applyOutcome(p, topic, out(hard, 0, 0)); // 1 of 1
    expect(p.memory.a.history.every((o) => !('card' in o))).toBe(true);
    expect(p.practice?.easy.card.kind).toBe('retry');
    expect(dueRetries(p, 60 * MIN).map((r) => r.card.id)).toEqual(['hard', 'easy']);
    expect(dueRetries(p, 60 * MIN, 'hard').map((r) => r.card.id)).toEqual(['easy']);
  });

  it('puts due struggled cards in the hand, and no fresh fix card on the same idea', () => {
    const c = card('x', 'a');
    const p = applyOutcome(fresh(), topic, { ...out(c, 1, 0), missingKeyPoints: [{ label: 'l', detail: 'd' }] });
    const soon = pickSlots(topic, p, MIN);
    expect(soon.some((s) => s.kind === 'retry')).toBe(false); // not due yet
    const later = pickSlots(topic, p, 20 * MIN);
    expect(later).toHaveLength(HAND.size);
    expect(later.filter((s) => s.kind === 'retry')).toEqual([expect.objectContaining({ cardId: 'x', conceptId: 'a' })]);
    expect(later.some((s) => s.kind === 'fix' && s.conceptId === 'a')).toBe(false);
    expect(pickSlots(topic, p, 20 * MIN, 'x').some((s) => s.kind === 'retry')).toBe(false); // in play now
  });
});
