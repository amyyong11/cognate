// Data types shared by the browser app and the API server.

/** Depth levels, shallow → deep. Order matters: index = depth. */
export type Level = 'recall' | 'explain' | 'connect' | 'apply';
export const LEVELS: Level[] = ['recall', 'explain', 'connect', 'apply'];

/** The audience the content is pitched at. */
export type StudentLevel = 'middle' | 'high' | 'university';

/** 0 = absent/off-target … 3 = fully meets the card's level. */
export type DepthScore = 0 | 1 | 2 | 3;

// ---------- Topic & concepts (from /api/topic or bundled content) ----------

export interface Concept {
  id: string; // kebab-case, unique within topic
  name: string;
  summary: string; // 2–3 accurate expert-agreed sentences (grading reference)
  prerequisites: string[]; // other concept ids
  misconceptions: string[]; // common ones, used for scoring + Fix cards
  sourceExcerpts?: string[]; // short quotes from pasted material
  /**
   * The passages of the student's notes behind this idea, kept from upload so card
   * writing and grading work from what the class actually teaches (no file is stored).
   */
  sourcePassages?: string[];
  sourceNote?: string; // where the material disagrees with established knowledge
  /**
   * The named points this idea's section of the notes covers (e.g. "Spearman's g and s",
   * "Factor analysis"). Each gets its own recall card in the deck.
   */
  points?: string[];
}

export interface Topic {
  id: string; // local id (slug + timestamp)
  title: string;
  level: StudentLevel;
  concepts: Concept[]; // ordered foundational → advanced
  sourceText?: string; // pasted notes, if the topic was made from them
  sourceFileName?: string; // an attached file the AI read when making the topic (the file itself isn't kept)
  /**
   * The cards made from the student's notes (each idea at each level), checked and maybe
   * edited by the student before teaching. Each is dealt once; later cards are written fresh.
   */
  deck?: Card[];
  /** The built-in sample notes: runs entirely offline, never calling the AI. */
  sample?: boolean;
  createdAt: number;
}

export type TopicStatus = 'ok' | 'too_broad' | 'too_thin' | 'declined';

/**
 * A file the student attached, sent to the AI as a document rather than pasted as text.
 * PDFs go as they are (base64), so the AI sees the pages themselves; text files, and Word
 * documents (converted to text in the browser, since the API reads PDF and plain text),
 * go as plain-text documents.
 */
export interface SourceFile {
  name: string;
  kind: 'pdf' | 'text';
  /** base64 for a PDF; the text itself otherwise. */
  data: string;
}

export interface TopicRequest {
  topic?: string;
  sourceText?: string;
  sourceFile?: SourceFile;
  level: StudentLevel;
}

export interface TopicResponse {
  status: TopicStatus;
  title?: string;
  concepts?: Concept[];
  suggestions?: string[]; // too_broad
  reason?: string; // too_thin / declined
}

// ---------- Cards & hands ----------

/** retry: the exact card the student struggled with before, asked again (never sent to the card writer). */
export type SlotKind = 'review' | 'fix' | 'learn' | 'stretch' | 'retry';

/** What the scheduler (code) decides to practise. */
export interface Slot {
  conceptId: string;
  level: Level;
  kind: SlotKind;
  reason: string; // human-readable, shown in the debug panel
  cardId?: string; // retry: the card to ask again (a key of TopicProgress.practice)
  focus?: string; // one of the concept's points: the card asks about that point only
}

/** A specific, checkable thing a good explanation must include. */
export interface KeyPoint {
  id: string; // kp1, kp2, …
  label: string; // short, student-facing, never gives the answer away
  detail: string; // hidden from the student; used only for grading
}

/** How the AI (or a template) asks it. */
export interface Card {
  id: string;
  conceptId: string;
  level: Level;
  kind: SlotKind;
  prompt: string; // ≤ 20 words
  goal: string; // what a good explanation achieves (grading reference)
  anchor: string; // one concrete scenario/example/character the whole chat is about
  keyPoints: KeyPoint[]; // 2–4
  pipOpening: string; // Rosy's first line; introduces the anchor
  source: 'ai' | 'template' | 'bundled' | 'student'; // student: written by hand on the review screen
  reason?: string; // copied from the slot
}

/** Per-concept summary of the learner sent to /api/hand. */
export interface LearnerConceptSummary {
  conceptId: string;
  level: Level;
  recentScores: DepthScore[];
  missingKeyPoints: string[]; // labels + hidden detail of points not yet explained
  misconceptions: string[];
  usedPrompts: string[];
}

export interface HandRequest {
  topic: Pick<Topic, 'title' | 'level'> & { fromNotes: boolean };
  concepts: Concept[]; // only the concepts referenced by the slots
  slots: Slot[];
  learner: LearnerConceptSummary[];
}

export type HandCard = Pick<Card, 'prompt' | 'goal' | 'anchor' | 'keyPoints' | 'pipOpening'> & { slotIndex: number };

export interface HandResponse {
  cards: HandCard[];
}

// ---------- Teaching chat ----------

export interface ChatMessage {
  role: 'pip' | 'student';
  text: string;
}

/** What the evaluate call sends. The card includes hidden key-point details. */
export interface EvaluateRequest {
  topic: Pick<Topic, 'title' | 'level'>;
  concept: Concept;
  card: Pick<Card, 'level' | 'kind' | 'prompt' | 'goal' | 'anchor' | 'keyPoints'>;
  history: ChatMessage[];
  studentMessage: string;
  /** A wrong belief Rosy picked up earlier and still holds, if any: the grader checks whether it's been corrected. */
  openMisconception?: string | null;
}

/** Hidden grading of the conversation so far. */
export interface Evaluation {
  covered: string[]; // key-point ids, cumulative across the conversation
  misconception: string | null;
  /** The open misconception (from the request) has now been corrected by the student. */
  misconception_fixed: boolean;
  offTopic: boolean;
  depth_score: DepthScore;
  missing_note: string | null;
}

export type ProbeType = 'example' | 'predict' | 'contrast' | 'define' | 'whyHow';
export const PROBE_TYPES: ProbeType[] = ['example', 'predict', 'contrast', 'define', 'whyHow'];

/** Rosy's next move, chosen by code (src/learning/conversation.ts). */
export type PipMove =
  | { kind: 'steer' }
  | { kind: 'echo'; misconception: string }
  | { kind: 'probe'; probeType: ProbeType }
  | { kind: 'teachBack' }
  | { kind: 'discuss' } // open conversation: respond to whatever the student said
  | { kind: 'wrap' } // the student ended the card with points still missing
  | { kind: 'close' }; // the student ended the card and Rosy learned it all

/** What the reply call sends: no hidden details, only labels. */
export interface ReplyRequest {
  move: PipMove;
  card: Pick<Card, 'level' | 'prompt' | 'anchor'> & { conceptName: string };
  targetKeyPoint: Pick<KeyPoint, 'id' | 'label'> | null;
  coveredLabels: string[];
  missingLabels: string[];
  recentMessages: ChatMessage[];
}

export interface ReplyResponse {
  pip_reply: string;
}

// ---------- Outcomes, memory, saved progress ----------

/** Result of one card's conversation. */
export interface CardOutcome {
  cardId: string;
  conceptId: string;
  level: Level;
  kind: SlotKind;
  prompt: string;
  depth_score: DepthScore; // best reached
  keyPointsCovered: number;
  keyPointsTotal: number;
  missingKeyPoints: Pick<KeyPoint, 'label' | 'detail'>[]; // a later card can target these
  misconception: string | null;
  at: number; // ms timestamp (includes debug clock offset)
  /** The card itself, so a card the student struggled with can be asked again. Not kept in history. */
  card?: Card;
}

/** Spaced-repetition + level state for one concept. */
export interface ConceptMemory {
  level: Level; // current frontier level
  stability: number | null; // days; null until first outcome ≥ 2
  lastReviewed: number | null; // ms timestamp
  history: CardOutcome[];
}

export type GrowthStage = 1 | 2 | 3 | 4 | 5 | 6;

export interface TopicProgress {
  stage: GrowthStage;
  memory: Record<string, ConceptMemory>; // by concept id
  nextHand: Card[] | null; // pre-generated in the background
  clockOffsetDays: number; // debug "skip ahead N days"
  /** Cards the student struggled with, by card id: spaced repetition per card (see learning/practice.ts). */
  practice?: Record<string, PracticeRecord>;
}

/** One card the student has struggled with, and when to ask it again. */
export interface PracticeRecord {
  card: Card;
  attempts: number;
  struggles: number; // attempts that didn't pass
  streak: number; // passes in a row since the last struggle
  lastScore: DepthScore;
  lastAt: number;
  dueAt: number | null; // null: recovered, no longer asked again on its own
}

/** Everything in localStorage. */
export interface SaveFile {
  version: 1;
  activeTopicId: string | null;
  topics: Record<string, { topic: Topic; progress: TopicProgress }>;
}
