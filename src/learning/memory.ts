// Spaced repetition: how well Rosy still remembers each concept, and when it comes back.
import type { ConceptMemory, Topic, TopicProgress } from '../../shared/types';
import { MEMORY } from './config';

const DAY = 86_400_000;

/** "Now" on the game clock, including the debug skip-ahead. */
export const gameNow = (progress: TopicProgress, now = Date.now()) => now + progress.clockOffsetDays * DAY;

/** Probability Rosy still recalls the concept: R = e^(−t/S). null until it has been learnt. */
export function recall(m: ConceptMemory | undefined, now: number): number | null {
  if (!m || m.stability === null || m.lastReviewed === null) return null;
  return Math.exp(-(now - m.lastReviewed) / (m.stability * DAY));
}

/** When recall drops below the review threshold (R = dueThreshold). */
export function dueAt(m: ConceptMemory | undefined): number | null {
  if (!m || m.stability === null || m.lastReviewed === null) return null;
  return m.lastReviewed + m.stability * Math.log(1 / MEMORY.dueThreshold) * DAY;
}

export const isDue = (m: ConceptMemory | undefined, now: number) => {
  const d = dueAt(m);
  return d !== null && d <= now;
};

export interface ReviewItem {
  conceptId: string;
  name: string;
  dueAt: number;
  due: boolean;
}

/** Learnt concepts, soonest review first. */
export function reviewQueue(topic: Topic, progress: TopicProgress, now: number): ReviewItem[] {
  return topic.concepts
    .map((c) => ({ c, d: dueAt(progress.memory[c.id]) }))
    .filter((x): x is { c: (typeof topic.concepts)[number]; d: number } => x.d !== null)
    .sort((a, b) => a.d - b.d)
    .map(({ c, d }) => ({ conceptId: c.id, name: c.name, dueAt: d, due: d <= now }));
}

/** "Now", "in 40 min", "in 3 h", "in 2 days". */
export function dueLabel(dueAt: number, now: number): string {
  const ms = dueAt - now;
  if (ms <= 0) return 'Now';
  const min = Math.round(ms / 60_000);
  if (min < 60) return `in ${Math.max(1, min)} min`;
  const h = Math.round(ms / 3_600_000);
  if (h < 24) return `in ${h} h`;
  const d = Math.round(ms / DAY);
  return `in ${d} day${d === 1 ? '' : 's'}`;
}
