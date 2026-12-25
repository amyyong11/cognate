// Turn scheduler slots into a hand of cards: AI-written where possible, templates otherwise.
import type { Card, HandRequest, LearnerConceptSummary, Topic, TopicProgress } from '../../shared/types';
import { writeHand } from '../api/client';
import { newConceptMemory } from './levels';
import { pickSlots } from './scheduler';
import { templateCard } from './templates';

export function learnerSummary(topic: Topic, progress: TopicProgress, conceptIds: string[]): LearnerConceptSummary[] {
  return conceptIds.map((id) => {
    const m = progress.memory[id] ?? newConceptMemory();
    const recent = m.history.slice(-4);
    return {
      conceptId: id,
      level: m.level,
      recentScores: recent.map((o) => o.depth_score),
      missingKeyPoints: (m.history.at(-1)?.missingKeyPoints ?? []).map((k) => `${k.label} (${k.detail})`),
      misconceptions: [...new Set(m.history.flatMap((o) => (o.misconception ? [o.misconception] : [])))].slice(-3),
      usedPrompts: m.history.map((o) => o.prompt).slice(-8),
    };
  });
}

/**
 * A hand written earlier (in the background, maybe days ago) is stale if the ideas due for
 * review have changed since: dealing it would skip a review or repeat one already done.
 */
export function handIsStale(hand: Card[], topic: Topic, progress: TopicProgress): boolean {
  const key = (ids: string[]) => [...ids].sort().join('|');
  const dueNow = pickSlots(topic, progress).filter((s) => s.kind === 'review').map((s) => s.conceptId);
  const inHand = hand.filter((c) => c.kind === 'review').map((c) => c.conceptId);
  return key(dueNow) !== key(inHand);
}

let handCounter = 0;

/** `inPlay`: the card being taught right now (its outcome isn't recorded yet), so it isn't repeated. */
export async function buildHand(topic: Topic, progress: TopicProgress, inPlay?: Card | null): Promise<Card[]> {
  const slots = pickSlots(topic, progress);
  const ids = [...new Set(slots.map((s) => s.conceptId))];
  const learner = learnerSummary(topic, progress, ids).map((l) =>
    inPlay && l.conceptId === inPlay.conceptId ? { ...l, usedPrompts: [...l.usedPrompts, inPlay.prompt] } : l,
  );
  const req: HandRequest = {
    topic: { title: topic.title, level: topic.level, fromNotes: !!topic.sourceText },
    concepts: topic.concepts.filter((c) => ids.includes(c.id)),
    slots,
    learner,
  };
  const { cards } = await writeHand(req);
  const stamp = `${Date.now().toString(36)}-${handCounter++}`;
  return slots.map((slot, i) => {
    const id = `${stamp}-${i}`;
    const ai = cards.find((c) => c.slotIndex === i);
    const concept = topic.concepts.find((c) => c.id === slot.conceptId)!;
    if (!ai) return templateCard(slot, concept, topic.concepts, id);
    const { slotIndex: _drop, ...rest } = ai;
    return { ...rest, id, conceptId: slot.conceptId, level: slot.level, kind: slot.kind, reason: slot.reason, source: 'ai' };
  });
}
