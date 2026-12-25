// Level progress per concept, and growth stages. Pure functions.
import { LEVELS, type CardOutcome, type ConceptMemory, type GrowthStage, type Level, type Topic, type TopicProgress } from '../../shared/types';
import { LEVEL_META, MAX_STAGE, MEMORY, PASS_SCORE, PASSES_TO_LEVEL_UP, PREREQ_LEVEL, STAGE_NAMES, STAGE_RULES } from './config';

export const levelIndex = (l: Level) => LEVELS.indexOf(l);

export const newConceptMemory = (): ConceptMemory => ({ level: 'recall', stability: null, lastReviewed: null, history: [] });

/** Outcomes ≥ PASS_SCORE recorded at this level. */
export const passesAt = (m: ConceptMemory, level: Level) =>
  m.history.filter((o) => o.level === level && o.depth_score >= PASS_SCORE).length;

/** Sidebar fill per level segment: mastered = 1, current = passes / needed, above = 0. */
export function levelFill(m: ConceptMemory): [number, number, number, number] {
  const cur = levelIndex(m.level);
  return LEVELS.map((lvl, i) =>
    i < cur ? 1 : i === cur ? Math.min(1, passesAt(m, lvl) / PASSES_TO_LEVEL_UP) : 0,
  ) as [number, number, number, number];
}

/** Record a card outcome and move the concept up a level if it has earned it. */
export function applyOutcome(progress: TopicProgress, topic: Topic, outcome: CardOutcome): TopicProgress {
  const memory = { ...progress.memory };
  const prev = memory[outcome.conceptId] ?? newConceptMemory();
  const m: ConceptMemory = { ...prev, history: [...prev.history, outcome] };

  // Memory: the first strong explanation starts the clock; every later card grows (or
  // shrinks) how long the idea lasts before it needs a review.
  const growth = MEMORY.growth[Math.max(0, Math.min(3, Math.round(outcome.depth_score)))];
  if (m.stability === null) m.stability = outcome.depth_score >= PASS_SCORE ? MEMORY.initialStabilityDays : null;
  else m.stability = Math.max(MEMORY.minStabilityDays, m.stability * growth);
  m.lastReviewed = outcome.at;

  const concept = topic.concepts.find((c) => c.id === outcome.conceptId);
  const prereqsReady = (concept?.prerequisites ?? []).every(
    (p) => levelIndex((memory[p] ?? newConceptMemory()).level) >= levelIndex(PREREQ_LEVEL),
  );
  const cur = levelIndex(m.level);
  const canLeaveRecall = m.level !== 'recall' || prereqsReady;
  if (cur < LEVELS.length - 1 && passesAt(m, m.level) >= PASSES_TO_LEVEL_UP && canLeaveRecall) {
    m.level = LEVELS[cur + 1];
  }
  memory[outcome.conceptId] = m;
  return { ...progress, memory };
}

/** A concept "reaches" a level once that level is unlocked (its current level is at or above it). */
export const reached = (m: ConceptMemory | undefined, level: Level) =>
  levelIndex((m ?? newConceptMemory()).level) >= levelIndex(level);

/** Highest stage whose rules all hold. Never goes down. */
export function stageFor(progress: TopicProgress, topic: Topic, liveScore = 0): GrowthStage {
  const mems = topic.concepts.map((c) => progress.memory[c.id]);
  const best = Math.max(liveScore, ...mems.flatMap((m) => m?.history.map((o) => o.depth_score) ?? [0]));
  let stage: GrowthStage = 1;
  for (let s = 2; s <= MAX_STAGE; s++) {
    const rule = STAGE_RULES[s as Exclude<GrowthStage, 1>];
    const ok =
      (rule.anyScoreAtLeast === undefined || best >= rule.anyScoreAtLeast) &&
      Object.entries(rule.atLeast ?? {}).every(([lvl, n]) => mems.filter((m) => reached(m, lvl as Level)).length >= n) &&
      (!rule.allAtLeast || mems.every((m) => reached(m, rule.allAtLeast!)));
    if (!ok) break;
    stage = s as GrowthStage;
  }
  return Math.max(stage, progress.stage) as GrowthStage;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * What the next stage needs, for the evolution meter: "Juvenile" and
 * "2 of 3 concepts at Explain". With progress, lists only what's still missing, with
 * counts; without (the growth preview), just the rule.
 */
export function nextStageGoal(stage: GrowthStage, topic: Topic, progress?: TopicProgress): { next: string; needs: string } | null {
  if (stage >= MAX_STAGE) return null;
  const nextStage = (stage + 1) as Exclude<GrowthStage, 1>;
  const rule = STAGE_RULES[nextStage];
  const mems = topic.concepts.map((c) => progress?.memory[c.id]);
  const total = topic.concepts.length;
  const needs: string[] = [];

  if (rule.anyScoreAtLeast !== undefined) {
    const best = Math.max(0, ...mems.flatMap((m) => m?.history.map((o) => o.depth_score) ?? []));
    if (!progress || best < rule.anyScoreAtLeast) needs.push('one strong explanation');
  }
  for (const [lvl, n] of Object.entries(rule.atLeast ?? {}) as [Level, number][]) {
    const have = mems.filter((m) => reached(m, lvl)).length;
    if (!progress) needs.push(`${plural(n, 'concept')} at ${LEVEL_META[lvl].name}`);
    else if (have < n) needs.push(`${Math.min(have, n)} of ${plural(n, 'concept')} at ${LEVEL_META[lvl].name}`);
  }
  if (rule.allAtLeast) {
    const have = mems.filter((m) => reached(m, rule.allAtLeast!)).length;
    if (!progress) needs.push(`every concept at ${LEVEL_META[rule.allAtLeast].name}`);
    else if (have < total) needs.push(`${have} of ${plural(total, 'concept')} at ${LEVEL_META[rule.allAtLeast].name}`);
  }
  return { next: STAGE_NAMES[nextStage - 1], needs: needs.join(' · ') || 'ready to evolve!' };
}
