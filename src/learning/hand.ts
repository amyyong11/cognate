// Turn scheduler slots into a hand of cards: AI-written where possible, templates otherwise.
import type { Card, Concept, HandRequest, LearnerConceptSummary, Slot, Topic, TopicProgress } from '../../shared/types';
import { LEVELS } from '../../shared/types';
import { isSampleTopic, writeHand } from '../api/client';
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
  const slots = pickSlots(topic, progress);
  const dueNow = slots.filter((s) => s.kind === 'review').map((s) => s.conceptId);
  const inHand = hand.filter((c) => c.kind === 'review').map((c) => c.conceptId);
  // Same for struggled cards that came due (or were retried) since the hand was written.
  const retryNow = slots.flatMap((s) => (s.kind === 'retry' && s.cardId ? [s.cardId] : []));
  const retryInHand = hand.filter((c) => c.kind === 'retry').map((c) => c.id);
  return key(dueNow) !== key(inHand) || key(retryNow) !== key(retryInHand);
}

let handCounter = 0;
const newStamp = () => `${Date.now().toString(36)}-${handCounter++}`;

/** The most slots /api/hand takes in one request. */
const MAX_SLOTS_PER_REQUEST = 8;

/**
 * Write cards for `slots` (AI where possible, templates otherwise), in batches the
 * server accepts. Returns one card per slot, in order.
 */
async function writeCards(
  topic: Topic,
  slots: Slot[],
  learner: LearnerConceptSummary[],
  opts: {
    /** Concepts the writer sees: by default only those in each batch. */
    concepts?: 'batch' | 'all';
    batchSize?: number;
    /** One request per concept (split at the server's limit), instead of fixed-size batches. */
    byConcept?: boolean;
    /** Called as each batch of cards is ready, in any order. */
    onBatch?: (cards: Card[]) => void;
  } = {},
): Promise<Card[]> {
  const { concepts = 'batch', batchSize = MAX_SLOTS_PER_REQUEST, byConcept = false, onBatch } = opts;
  const stamp = newStamp();
  const fromNotes = !!(topic.sourceText || topic.sourceFileName);
  const batches: { start: number; slots: Slot[] }[] = [];
  for (let i = 0; i < slots.length; ) {
    let end = Math.min(i + (byConcept ? MAX_SLOTS_PER_REQUEST : batchSize), slots.length);
    if (byConcept) {
      const id = slots[i].conceptId;
      end = i;
      while (end < slots.length && slots[end].conceptId === id && end - i < MAX_SLOTS_PER_REQUEST) end++;
    }
    batches.push({ start: i, slots: slots.slice(i, end) });
    i = end;
  }

  const done = await Promise.all(
    batches.map(async ({ start, slots: batch }) => {
      const ids = new Set(batch.map((s) => s.conceptId));
      const req: HandRequest = {
        topic: { title: topic.title, level: topic.level, fromNotes },
        concepts: concepts === 'all' ? topic.concepts : topic.concepts.filter((c) => ids.has(c.id)),
        slots: batch,
        learner: learner.filter((l) => ids.has(l.conceptId)),
      };
      const { cards } = await writeHand(req, isSampleTopic(topic));
      const made = batch.map((slot, j): Card => {
        const id = `${stamp}-${start + j}`;
        const ai = cards.find((c) => c.slotIndex === j);
        const concept = topic.concepts.find((c) => c.id === slot.conceptId)!;
        if (!ai) return templateCard(slot, concept, topic.concepts, id);
        const { slotIndex: _drop, ...rest } = ai;
        return { ...rest, id, conceptId: slot.conceptId, level: slot.level, kind: slot.kind, reason: slot.reason, source: 'ai' };
      });
      onBatch?.(made);
      return made;
    }),
  );
  return done.flat();
}

/** An idea's deck slots: one recall card per point from the notes (or one for the idea), then one per other level. */
function deckSlots(c: Concept, reason: string): Slot[] {
  return LEVELS.flatMap((level): Slot[] =>
    level === 'recall' && c.points?.length
      ? c.points.map((focus) => ({ conceptId: c.id, level, kind: 'learn', reason, focus }))
      : [{ conceptId: c.id, level, kind: 'learn', reason }],
  );
}

/** How many cards buildDeck writes for a topic. */
export const deckSize = (topic: Topic) => topic.concepts.reduce((n, c) => n + deckSlots(c, '').length, 0);

/**
 * Every card for a topic made from notes: each point of each idea, then each idea at the
 * other levels, in teaching order. One request per idea, all at once, so each idea's cards
 * arrive as soon as they're written.
 */
export function buildDeck(topic: Topic, onBatch?: (cards: Card[]) => void): Promise<Card[]> {
  const slots = topic.concepts.flatMap((c) => deckSlots(c, 'From your notes'));
  return writeCards(topic, slots, [], { concepts: 'all', byConcept: true, onBatch });
}

/** The four cards (one per level) for one idea the student added on the review screen. */
export function buildIdeaCards(topic: Topic, conceptId: string): Promise<Card[]> {
  const slots: Slot[] = LEVELS.map((level) => ({ conceptId, level, kind: 'learn' as const, reason: 'Your idea' }));
  return writeCards(topic, slots, [], { concepts: 'all', batchSize: LEVELS.length });
}

/** `inPlay`: the card being taught right now (its outcome isn't recorded yet), so it isn't repeated. */
export async function buildHand(topic: Topic, progress: TopicProgress, inPlay?: Card | null): Promise<Card[]> {
  // A retry whose card can't be found (shouldn't happen) becomes a fresh card on the same idea.
  const slots = pickSlots(topic, progress, undefined, inPlay?.id).map((s): Slot =>
    s.kind === 'retry' && !(s.cardId && progress.practice?.[s.cardId]) ? { ...s, kind: 'fix', cardId: undefined } : s,
  );
  const ids = [...new Set(slots.map((s) => s.conceptId))];
  const learner = learnerSummary(topic, progress, ids).map((l) =>
    inPlay && l.conceptId === inPlay.conceptId ? { ...l, usedPrompts: [...l.usedPrompts, inPlay.prompt] } : l,
  );

  // Cards from the student's checked deck go first, each one dealt only once.
  const taught = new Set(Object.values(progress.memory).flatMap((m) => m.history.map((o) => o.prompt)));
  if (inPlay) taught.add(inPlay.prompt);
  // Struggled cards are asked again exactly as they were (same id, so the practice record follows).
  const retried = slots.map((slot) => (slot.kind === 'retry' && slot.cardId ? progress.practice?.[slot.cardId]?.card : undefined));
  retried.forEach((c) => c && taught.add(c.prompt));
  const fromDeck: (Card | null)[] = slots.map((slot, i) => {
    const again = retried[i];
    if (again) return { ...again, kind: 'retry', reason: slot.reason };
    const c = topic.deck?.find(
      (d) => d.conceptId === slot.conceptId && d.level === slot.level && !taught.has(d.prompt),
    );
    if (!c) return null;
    taught.add(c.prompt);
    return { ...c, kind: slot.kind, reason: slot.reason };
  });

  const missing = slots.flatMap((s, i) => (fromDeck[i] ? [] : [i]));
  // Fresh cards mustn't repeat a deck card dealt in this same hand.
  const dealt = fromDeck.filter((c): c is Card => !!c);
  const learnerPlusDeck = learner.map((l) => ({
    ...l,
    usedPrompts: [...l.usedPrompts, ...dealt.filter((c) => c.conceptId === l.conceptId).map((c) => c.prompt)],
  }));
  const written = missing.length
    ? await writeCards(
        topic,
        missing.map((i) => slots[i]),
        learnerPlusDeck,
      )
    : [];
  const stamp = newStamp();
  return slots.map((_, i) => {
    const d = fromDeck[i];
    if (d && retried[i]) return d; // keeps its id
    return d ? { ...d, id: `${stamp}-d${i}` } : written[missing.indexOf(i)];
  });
}
