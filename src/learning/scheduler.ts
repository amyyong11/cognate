// TEMPORARY slot picker so any topic can be played now.
// Step 6 replaces this with the full scheduler (review / fix / learn / stretch + memory model).
import { LEVELS, type CardOutcome, type Slot, type Topic, type TopicProgress } from '../../shared/types';
import { HAND } from './config';
import { levelIndex, newConceptMemory } from './levels';

export function pickSlots(topic: Topic, progress: TopicProgress): Slot[] {
  const mem = (id: string) => progress.memory[id] ?? newConceptMemory();
  const slots: Slot[] = [];

  // Fix: the concept whose most recent card left key points missing or showed a misconception.
  const recent = topic.concepts
    .map((c) => mem(c.id).history.at(-1))
    .filter((o): o is CardOutcome => !!o && (o.missingKeyPoints.length > 0 || !!o.misconception))
    .sort((a, b) => b.at - a.at)[0];
  if (recent) {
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
