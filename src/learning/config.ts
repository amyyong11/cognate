// Every tunable number and name in the learning model lives here.
import type { Level, GrowthStage } from '../../shared/types';

// ---------- Depth levels ----------
/** color: the level's fill. ink: text on that fill. text: the level as coloured text on cream. */
const lvl = (l: Level) => ({ color: `var(--lvl-${l})`, ink: `var(--lvl-${l}-ink)`, text: `var(--lvl-${l}-text)` });
export const LEVEL_META: Record<Level, { name: string; color: string; ink: string; text: string; blurb: string }> = {
  recall: { name: 'Recall', ...lvl('recall'), blurb: 'States what it is' },
  explain: { name: 'Explain', ...lvl('explain'), blurb: 'Says why or how' },
  connect: { name: 'Connect', ...lvl('connect'), blurb: 'Links two ideas' },
  apply: { name: 'Apply', ...lvl('apply'), blurb: 'Uses it in a new case' },
};

/** CSS variables for something painted in a level's colour (--lvl, --lvl-ink, --lvl-text). */
export const levelVars = (l: Level) =>
  ({ '--lvl': LEVEL_META[l].color, '--lvl-ink': LEVEL_META[l].ink, '--lvl-text': LEVEL_META[l].text }) as Record<string, string>;

/** Outcomes ≥ PASS_SCORE at a level needed to unlock the next level. */
export const PASS_SCORE = 2;
export const PASSES_TO_LEVEL_UP = 2;
/** Prerequisites must reach this level before a concept moves past Recall. */
export const PREREQ_LEVEL: Level = 'explain';

// ---------- Memory model (spaced repetition) ----------
export const MEMORY = {
  initialStabilityDays: 1,
  dueThreshold: 0.85, // due for review when recall probability R < this
  minStabilityDays: 0.25,
  /** Stability multiplier by outcome score 0..3. */
  growth: [0.4, 1.0, 1.8, 2.5] as const,
};

// ---------- Per-card practice (cards the student struggled with) ----------
export const PRACTICE = {
  /** After a struggle, ask the same card again this many minutes later, by the score it got (0, 1). */
  retryMinutes: [5, 15] as const,
  /** After passing a card they'd struggled with: days until it's asked again, doubling with each pass. */
  confirmDays: 1,
  /** Passes in a row (since the last struggle) before a card stops being asked again on its own. */
  recoverAfter: 2,
  /** Most struggled cards in one hand. */
  maxPerHand: 2,
};

// ---------- Hand scheduler ----------
export const HAND = {
  size: 6,
  maxReview: 2,
  maxFix: 1,
  minLearn: 2,
  maxLearn: 3,
  stretch: 1,
  /** Allow a concept twice in a hand only when there are fewer than this many concepts. */
  minConceptsForUnique: 4,
};

// ---------- Conversation with Rosy (src/learning/conversation.ts) ----------
export const CONVERSATION = {
  /** Guided follow-up questions per card; after these Rosy just discusses freely. */
  maxProbes: 3,
};

// ---------- Growth stages ----------
/** Rename stages here. Index 0 = stage 1. Models: public/models/stage-N.glb (built by `npm run models`). */
export const STAGE_NAMES = ['Egg', 'Hatchling', 'Baby', 'Juvenile', 'Adult', 'Guardian'] as const;
export const MAX_STAGE = STAGE_NAMES.length as GrowthStage;

export const stageModel = (stage: GrowthStage) => `/models/stage-${stage}.glb`;

/**
 * Thresholds to reach each stage (2..6). A stage is reached when every
 * listed condition holds. `atLeast` = number of concepts at or above that level;
 * `allAtLeast` = every concept must be at or above that level.
 */
export const STAGE_RULES: Record<Exclude<GrowthStage, 1>, {
  anyScoreAtLeast?: number;
  atLeast?: Partial<Record<Level, number>>;
  allAtLeast?: Level;
}> = {
  2: { anyScoreAtLeast: 2 }, // Hatchling: first strong explanation
  3: { atLeast: { explain: 2 } }, // Baby
  4: { atLeast: { explain: 3, connect: 1 } }, // Juvenile
  5: { atLeast: { connect: 3, apply: 1 } }, // Adult
  6: { allAtLeast: 'connect', atLeast: { apply: 2 } }, // Guardian
};

/** What Rosy says about each stage in the growth preview (first person, matches STAGE_RULES). */
export const STAGE_BLURBS: Record<GrowthStage, string> = {
  1: "I'm still an Egg! I'll hatch the first time you give me a really strong explanation.",
  2: "I hatched! I'll grow into a Baby once you've taught me two ideas up to Explain.",
  3: "I'm a Baby now! Get three ideas to Explain and one to Connect, and I'll be a Juvenile.",
  4: "Juvenile Rosy, ready to prance! Three ideas at Connect and one at Apply will make me an Adult.",
  5: "I'm all grown up! Bring every idea to Connect and two to Apply, and I'll become a Guardian.",
  6: "Guardian Rosy! You've taught me everything deeply. This is my final form.",
};
