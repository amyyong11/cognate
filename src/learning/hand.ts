// Turn scheduler slots into a hand of cards: AI-written where possible, templates otherwise.
import type { Card, HandRequest, LearnerConceptSummary, Slot, Topic, TopicProgress } from '../../shared/types';
import { LEVELS } from '../../shared/types';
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
const newStamp = () => `${Date.now().toString(36)}-${handCounter++}`;

/** The most slots /api/hand takes in one request. */
const MAX_SLOTS_PER_REQUEST = 8;

/**
 * Write cards for `slots` (AI where possible, templates otherwise), in batches the
 * server accepts. Returns one card per slot, in order.
 */
async function writeCards(topic: Topic, slots: Slot[], learner: LearnerConceptSummary[], concepts = topic.concepts) {
  const stamp = newStamp();
  const batches: Slot[][] = [];
  for (let i = 0; i < slots.length; i += MAX_SLOTS_PER_REQUEST) batches.push(slots.slice(i, i + MAX_SLOTS_PER_REQUEST));
  const fromNotes = !!(topic.sourceText || topic.sourceFileName);
  const written = await Promise.all(
    batches.map((batch) => {
      const ids = new Set(batch.map((s) => s.conceptId));
      const req: HandRequest = {
        topic: { title: topic.title, level: topic.level, fromNotes },
        concepts: concepts.filter((c) => ids.has(c.id)),
        slots: batch,
        learner: learner.filter((l) => ids.has(l.conceptId)),
      };
      return writeHand(req).then((r) => r.cards);
    }),
  );
  return slots.map((slot, i): Card => {
    const id = `${stamp}-${i}`;
    const b = Math.floor(i / MAX_SLOTS_PER_REQUEST);
    const ai = written[b].find((c) => c.slotIndex === i % MAX_SLOTS_PER_REQUEST);
    const concept = topic.concepts.find((c) => c.id === slot.conceptId)!;
    if (!ai) return templateCard(slot, concept, topic.concepts, id);
    const { slotIndex: _drop, ...rest } = ai;
    return { ...rest, id, conceptId: slot.conceptId, level: slot.level, kind: slot.kind, reason: slot.reason, source: 'ai' };
  });
}

/** Every card for a topic made from notes: each idea at each level, in teaching order. */
export function buildDeck(topic: Topic): Promise<Card[]> {
  const slots: Slot[] = topic.concepts.flatMap((c) =>
    LEVELS.map((level) => ({ conceptId: c.id, level, kind: 'learn' as const, reason: 'From your notes' })),
  );
  return writeCards(topic, slots, []);
}

/** `inPlay`: the card being taught right now (its outcome isn't recorded yet), so it isn't repeated. */
export async function buildHand(topic: Topic, progress: TopicProgress, inPlay?: Card | null): Promise<Card[]> {
  const slots = pickSlots(topic, progress);
  const ids = [...new Set(slots.map((s) => s.conceptId))];
  const learner = learnerSummary(topic, progress, ids).map((l) =>
    inPlay && l.conceptId === inPlay.conceptId ? { ...l, usedPrompts: [...l.usedPrompts, inPlay.prompt] } : l,
  );

  // Cards from the student's checked deck go first, each one dealt only once.
  const taught = new Set(Object.values(progress.memory).flatMap((m) => m.history.map((o) => o.prompt)));
  if (inPlay) taught.add(inPlay.prompt);
  const fromDeck: (Card | null)[] = slots.map((slot) => {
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
        topic.concepts.filter((c) => ids.includes(c.id)),
      )
    : [];
  const stamp = newStamp();
  return slots.map((_, i) => {
    const d = fromDeck[i];
    return d ? { ...d, id: `${stamp}-d${i}` } : written[missing.indexOf(i)];
  });
}
