// Deals the six slots of a hand, in this order:
//   review  – ideas the memory model says are fading (spaced repetition), most faded first
//   retry   – the very cards the student struggled with, due again (spaced per card), hardest first
//   fix     – the idea whose last card left gaps or showed a misconception (a fresh card on it)
//   learn   – least-advanced ideas, foundational order as tiebreak
//   stretch – one level above the most advanced idea
import { LEVELS, type CardOutcome, type Level, type Slot, type Topic, type TopicProgress } from '../../shared/types';
import { HAND, PASS_SCORE, PRACTICE } from './config';
import { levelIndex, newConceptMemory } from './levels';
import { gameNow, isDue, recall } from './memory';
import { dueRetries } from './practice';

/** A review asks again at the deepest level the student has already shown they understand. */
function reviewLevel(history: CardOutcome[], current: Level): Level {
  const passed = history.filter((o) => o.depth_score >= PASS_SCORE).map((o) => levelIndex(o.level));
  return passed.length ? LEVELS[Math.max(...passed)] : current;
}

/** `skipCardId`: the card being taught right now, so it isn't dealt again in the next hand. */
export function pickSlots(topic: Topic, progress: TopicProgress, now = gameNow(progress), skipCardId?: string): Slot[] {
  const mem = (id: string) => progress.memory[id] ?? newConceptMemory();
  const slots: Slot[] = [];

  // Review: due ideas (recall below the threshold), the most faded first.
  const due = topic.concepts
    .filter((c) => isDue(progress.memory[c.id], now))
    .map((c) => ({ c, r: recall(progress.memory[c.id], now) ?? 1 }))
    .sort((a, b) => a.r - b.r)
    .slice(0, HAND.maxReview);
  for (const { c, r } of due) {
    const m = mem(c.id);
    slots.push({
      conceptId: c.id,
      level: reviewLevel(m.history, m.level),
      kind: 'review',
      reason: `review: recall down to ${Math.round(r * 100)}%`,
    });
  }

  // Retry: cards the student struggled with, due again. Ideas still in the topic only.
  const ideas = new Set(topic.concepts.map((c) => c.id));
  for (const r of dueRetries(progress, now, skipCardId).filter((r) => ideas.has(r.card.conceptId)).slice(0, PRACTICE.maxPerHand)) {
    if (slots.length >= HAND.size - 1) break;
    slots.push({
      conceptId: r.card.conceptId,
      level: r.card.level,
      kind: 'retry',
      cardId: r.card.id,
      reason: `retry: struggled ${r.struggles} of ${r.attempts} time${r.attempts === 1 ? '' : 's'}`,
    });
  }

  // Fix: the concept whose most recent card left key points missing or showed a misconception
  // (skipped when that card is already being retried: the retry is the fix).
  const recent = topic.concepts
    .map((c) => mem(c.id).history.at(-1))
    .filter((o): o is CardOutcome => !!o && (o.missingKeyPoints.length > 0 || !!o.misconception))
    .sort((a, b) => b.at - a.at)[0];
  if (recent && slots.length < HAND.size - 1 && !slots.some((s) => s.kind === 'retry' && s.conceptId === recent.conceptId)) {
    slots.push({ conceptId: recent.conceptId, level: mem(recent.conceptId).level, kind: 'fix', reason: 'fix: last card left gaps' });
  }

  // Learn: least-advanced concepts first, foundational order as tiebreak.
  const order = [...topic.concepts].sort((a, b) => levelIndex(mem(a.id).level) - levelIndex(mem(b.id).level));
  const allowRepeat = topic.concepts.length < HAND.minConceptsForUnique;
  for (let pass = 0; slots.length < HAND.size - 1 && pass < 3; pass++) {
    for (const c of order) {
      if (slots.length >= HAND.size - 1) break;
      if (!allowRepeat && slots.some((s) => s.conceptId === c.id)) continue;
      slots.push({ conceptId: c.id, level: mem(c.id).level, kind: 'learn', reason: `learn: working at ${mem(c.id).level}` });
    }
    if (!allowRepeat) break;
  }

  // Stretch: one level above the most advanced concept not already in the hand (or any).
  const stretchFrom =
    [...topic.concepts].reverse().find((c) => !slots.some((s) => s.conceptId === c.id) && levelIndex(mem(c.id).level) < 3) ??
    [...order].reverse().find((c) => levelIndex(mem(c.id).level) < 3);
  if (stretchFrom) {
    const lvl = LEVELS[levelIndex(mem(stretchFrom.id).level) + 1];
    slots.push({ conceptId: stretchFrom.id, level: lvl, kind: 'stretch', reason: `stretch: one level up (${lvl})` });
  }
  // Fill up if needed (tiny topics).
  while (slots.length < HAND.size) {
    const c = order[slots.length % order.length];
    slots.push({ conceptId: c.id, level: mem(c.id).level, kind: 'learn', reason: 'learn: fill' });
  }
  return slots.slice(0, HAND.size);
}
