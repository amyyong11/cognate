// What Rosy has learned about each idea, and the wrong beliefs she holds, for the "What Rosy understands" panel.
// Built only from what the app already records (no extra AI call), so it works offline too.
//
// Why the mix-ups are shown: in teachable-agent research (Betty's Brain; Roscoe & Chi 2007)
// students learn most when they can see the agent's mistakes and set about fixing them.
import { LEVELS, type ConceptMemory, type Topic, type TopicProgress } from '../../shared/types';
import { PASS_SCORE, PASSES_TO_LEVEL_UP } from './config';
import { levelIndex, newConceptMemory } from './levels';

/** "thinks binary search works on an unsorted list" → "binary search works on an unsorted list" */
const belief = (m: string) => {
  const s = m.trim().replace(/^(the student\s+)?(thinks|believes|says)\s+(that\s+)?/i, '').replace(/[.!?]+$/, '');
  return s.charAt(0).toLowerCase() + s.slice(1);
};

/**
 * How much of an idea Rosy has learned, 0..1: a quarter per level (Recall, Explain, Connect,
 * Apply). Levels she has moved past count in full. The level she's on fills by passing cards
 * (PASSES_TO_LEVEL_UP to move on); a card that didn't pass yet still counts for part of one,
 * by its depth score, so the bar moves while the student is explaining.
 */
export function learned(m: ConceptMemory = newConceptMemory()): number {
  const cur = levelIndex(m.level);
  const atLevel = m.history.filter((o) => o.level === m.level);
  const passes = atLevel.filter((o) => o.depth_score >= PASS_SCORE).length;
  const last = atLevel.at(-1);
  const partial = last && last.depth_score < PASS_SCORE ? last.depth_score / PASS_SCORE : 0;
  const within = Math.min(1, (passes + partial) / PASSES_TO_LEVEL_UP);
  return (cur + within) / LEVELS.length;
}

export interface MixUp {
  conceptId: string;
  conceptName: string;
  /** The wrong belief, phrased as what Rosy thinks ("an algorithm is the same thing as a program"). */
  belief: string;
}

/**
 * Every wrong belief Rosy holds right now: one per idea, from its latest card (a belief stays
 * until the student corrects it). Most recent first.
 */
export function mixUps(topic: Topic, progress: TopicProgress): MixUp[] {
  return topic.concepts
    .map((c) => ({ c, last: progress.memory[c.id]?.history.at(-1) }))
    .filter((x) => !!x.last?.misconception)
    .sort((a, b) => b.last!.at - a.last!.at)
    .map(({ c, last }) => ({ conceptId: c.id, conceptName: c.name, belief: belief(last!.misconception!) }));
}
