// Validates request bodies and model output. Never trust either.
import type {
  Concept,
  DepthScore,
  EvaluateRequest,
  Evaluation,
  HandCard,
  HandRequest,
  HandResponse,
  KeyPoint,
  PipMove,
  ReplyRequest,
  SlotKind,
  SourceFile,
  StudentLevel,
  TopicRequest,
  TopicResponse,
} from '../shared/types';
import { LEVELS, PROBE_TYPES } from '../shared/types.js';

export const MAX_SOURCE_CHARS = 30000;
/** Most ideas one topic can have: notes are broken into every topic they cover, up to this. */
export const MAX_CONCEPTS = 20;
/** Most named points per idea: each becomes a recall card, and an idea's cards fit one /api/hand request (8). */
export const MAX_POINTS = 5;
/** An attached PDF, base64: the client caps files at 20 MB, which is ~26.7M characters. */
export const MAX_PDF_BASE64_CHARS = 28_000_000;
/** An attached text document (from .docx, .txt or .md). Matches the client's cap. */
export const MAX_FILE_TEXT_CHARS = 750_000;
const STUDENT_LEVELS: StudentLevel[] = ['middle', 'high', 'university'];
const SLOT_KINDS: SlotKind[] = ['review', 'fix', 'learn', 'stretch'];
const strList = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, maxLen)).slice(0, maxItems) : [];

const isStr = (v: unknown, max = 4000): v is string => typeof v === 'string' && v.length <= max;

const parseJSON = (text: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};
const optStr = (v: unknown, max = 400) => (isStr(v, max) && v.trim() ? v.trim() : null);

function parseKeyPoints(v: unknown): KeyPoint[] {
  if (!Array.isArray(v)) return [];
  const out: KeyPoint[] = [];
  for (const k of v.slice(0, 4) as Record<string, unknown>[]) {
    if (!isStr(k?.label, 120) || !isStr(k?.detail, 500) || !k.label.trim() || !k.detail.trim()) continue;
    out.push({ id: `kp${out.length + 1}`, label: k.label.trim(), detail: k.detail.trim() });
  }
  return out;
}

const isMessages = (v: unknown, max: number) =>
  Array.isArray(v) && v.length <= max && v.every((m) => (m?.role === 'pip' || m?.role === 'student') && isStr(m.text));

// ---------- /api/teach/evaluate ----------

export function parseEvaluateRequest(body: unknown): EvaluateRequest | null {
  const b = body as Partial<EvaluateRequest> | null;
  if (!b?.topic || !b.concept || !b.card) return null;
  if (!isStr(b.topic.title, 200) || !isStr(b.concept.name, 200) || !isStr(b.concept.summary)) return null;
  const c = b.card;
  if (!LEVELS.includes(c.level) || !isStr(c.prompt, 500) || !isStr(c.goal, 600) || !isStr(c.anchor, 600)) return null;
  if (!Array.isArray(c.keyPoints) || c.keyPoints.length < 1 || c.keyPoints.length > 4) return null;
  if (!c.keyPoints.every((k) => isStr(k?.id, 20) && isStr(k.label, 200) && isStr(k.detail, 600))) return null;
  if (!isStr(b.studentMessage, 4000) || !b.studentMessage.trim()) return null;
  if (!isMessages(b.history, 40)) return null;
  if (b.openMisconception != null && !isStr(b.openMisconception, 400)) return null;
  return b as EvaluateRequest;
}

/** Returns null if the model output is unusable; `covered` is limited to the card's real ids. */
export function parseEvaluation(text: string, keyPointIds: string[]): Evaluation | null {
  const raw = parseJSON(text);
  if (!raw) return null;
  const score = Number(raw.depth_score);
  if (!Number.isInteger(score) || score < 0 || score > 3) return null;
  if (!Array.isArray(raw.covered) || typeof raw.offTopic !== 'boolean') return null;
  const valid = new Set(keyPointIds);
  return {
    covered: [...new Set(raw.covered.filter((id): id is string => typeof id === 'string' && valid.has(id)))],
    misconception: optStr(raw.misconception),
    misconception_fixed: raw.misconception_fixed === true,
    offTopic: raw.offTopic,
    depth_score: score as DepthScore,
    missing_note: optStr(raw.missing_note, 200),
  };
}

/** Used when evaluation fails: nothing new counted, so code falls back to probing the first missing point. */
export const FALLBACK_EVALUATION: Evaluation = {
  covered: [],
  misconception: null,
  misconception_fixed: false,
  offTopic: false,
  depth_score: 0,
  missing_note: null,
};

// ---------- /api/teach/reply ----------

const MOVE_KINDS = ['steer', 'echo', 'probe', 'teachBack', 'discuss', 'wrap', 'close'];

export function parseReplyRequest(body: unknown): ReplyRequest | null {
  const b = body as Partial<ReplyRequest> | null;
  const m = b?.move as PipMove | undefined;
  if (!m || !MOVE_KINDS.includes(m.kind)) return null;
  if (m.kind === 'probe' && !PROBE_TYPES.includes(m.probeType)) return null;
  if (m.kind === 'echo' && !isStr(m.misconception, 400)) return null;
  const c = b!.card;
  if (!c || !LEVELS.includes(c.level) || !isStr(c.prompt, 500) || !isStr(c.anchor, 600) || !isStr(c.conceptName, 200)) return null;
  const t = b!.targetKeyPoint;
  if (t !== null && (!t || !isStr(t.id, 20) || !isStr(t.label, 200))) return null;
  if (!isMessages(b!.recentMessages, 12)) return null;
  return {
    move: m,
    card: { level: c.level, prompt: c.prompt, anchor: c.anchor, conceptName: c.conceptName },
    targetKeyPoint: t ? { id: t.id, label: t.label } : null, // never forward a hidden detail
    coveredLabels: strList(b!.coveredLabels, 4, 200),
    missingLabels: strList(b!.missingLabels, 4, 200),
    recentMessages: b!.recentMessages!,
  };
}

export function parseReply(text: string): string | null {
  const raw = parseJSON(text);
  const r = optStr(raw?.pip_reply, 400);
  return r;
}

// ---------- /api/topic ----------

export function parseTopicRequest(body: unknown): TopicRequest | null {
  const b = body as Partial<TopicRequest> | null;
  if (!b || !STUDENT_LEVELS.includes(b.level as StudentLevel)) return null;
  const topic = typeof b.topic === 'string' ? b.topic.trim().slice(0, 200) : '';
  const sourceText = typeof b.sourceText === 'string' ? b.sourceText.trim() : '';
  if (sourceText.length > MAX_SOURCE_CHARS) return null;
  let sourceFile: SourceFile | undefined;
  if (b.sourceFile !== undefined) {
    sourceFile = parseSourceFile(b.sourceFile) ?? undefined;
    if (!sourceFile) return null;
  }
  if (!topic && !sourceText && !sourceFile) return null;
  return { level: b.level as StudentLevel, topic: topic || undefined, sourceText: sourceText || undefined, sourceFile };
}

function parseSourceFile(f: unknown): SourceFile | null {
  const s = f as Partial<SourceFile> | null;
  if (!s || typeof s.name !== 'string' || typeof s.data !== 'string') return null;
  const name = s.name.trim().slice(0, 200) || 'Attached file';
  if (s.kind === 'pdf') {
    if (!s.data || s.data.length > MAX_PDF_BASE64_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(s.data)) return null;
    return { name, kind: 'pdf', data: s.data };
  }
  if (s.kind === 'text') {
    const data = s.data.trim();
    if (!data || data.length > MAX_FILE_TEXT_CHARS) return null;
    return { name, kind: 'text', data };
  }
  return null;
}

const kebab = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'concept';

export function parseTopicResponse(text: string): TopicResponse | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const status = raw.status;
  const reason = isStr(raw.reason, 600) ? raw.reason.trim() : '';
  if (status === 'declined' || status === 'too_thin') {
    return { status, reason: reason || (status === 'declined' ? "Let's pick a different topic to teach Rosy." : 'Could you add a bit more material?') };
  }
  if (status === 'too_broad') {
    const suggestions = strList(raw.suggestions, 5, 80);
    return suggestions.length ? { status, suggestions } : null;
  }
  if (status !== 'ok' || !Array.isArray(raw.concepts)) return null;

  const seen = new Set<string>();
  const concepts: Concept[] = [];
  for (const c of raw.concepts.slice(0, MAX_CONCEPTS) as Record<string, unknown>[]) {
    if (!isStr(c?.name, 80) || !isStr(c?.summary, 1200) || !c.name.trim() || !c.summary.trim()) continue;
    let id = kebab(isStr(c.id, 80) && c.id ? c.id : c.name);
    while (seen.has(id)) id += '-2';
    seen.add(id);
    const note = isStr(c.sourceNote, 600) ? c.sourceNote.trim() : '';
    concepts.push({
      id,
      name: c.name.trim(),
      summary: c.summary.trim(),
      prerequisites: strList(c.prerequisites, 6, 80).map(kebab),
      misconceptions: strList(c.misconceptions, 3, 200),
      sourceExcerpts: strList(c.sourceExcerpts, 3, 240),
      sourcePassages: strList(c.sourcePassages, 3, 1500),
      ...(note ? { sourceNote: note } : {}),
      ...(strList(c.points, MAX_POINTS, 120).length ? { points: strList(c.points, MAX_POINTS, 120) } : {}),
    });
  }
  if (concepts.length < 3) return null;
  // Prerequisites must point at earlier concepts in the list (keeps the graph acyclic).
  concepts.forEach((c, i) => {
    const earlier = new Set(concepts.slice(0, i).map((x) => x.id));
    c.prerequisites = [...new Set(c.prerequisites)].filter((p) => earlier.has(p));
  });
  const title = isStr(raw.title, 120) && raw.title.trim() ? raw.title.trim() : concepts[0].name;
  return { status: 'ok', title, concepts };
}

// ---------- /api/hand ----------

export function parseHandRequest(body: unknown): HandRequest | null {
  const b = body as Partial<HandRequest> | null;
  if (!b?.topic || !isStr(b.topic.title, 200) || !Array.isArray(b.concepts) || !Array.isArray(b.slots)) return null;
  if (b.slots.length < 1 || b.slots.length > 8 || b.concepts.length > MAX_CONCEPTS) return null;
  const ids = new Set(b.concepts.map((c) => c?.id));
  const slotsOk = b.slots.every(
    (s) => ids.has(s?.conceptId) && LEVELS.includes(s.level) && SLOT_KINDS.includes(s.kind) && (s.focus === undefined || isStr(s.focus, 120)),
  );
  if (!slotsOk) return null;
  return { ...(b as HandRequest), learner: Array.isArray(b.learner) ? b.learner.slice(0, 12) : [] };
}

export function parseHandResponse(text: string, slotCount: number): HandResponse {
  const raw = parseJSON(text);
  const cards: HandCard[] = [];
  const used = new Set<number>();
  for (const c of Array.isArray(raw?.cards) ? (raw.cards as Record<string, unknown>[]) : []) {
    const i = Number(c?.slotIndex);
    if (!Number.isInteger(i) || i < 0 || i >= slotCount || used.has(i)) continue;
    const prompt = optStr(c.prompt, 200);
    const goal = optStr(c.goal, 400);
    const anchor = optStr(c.anchor, 500);
    const pipOpening = optStr(c.pipOpening, 400);
    const keyPoints = parseKeyPoints(c.keyPoints);
    if (!prompt || !goal || !anchor || !pipOpening || keyPoints.length < 2) continue;
    used.add(i);
    cards.push({ slotIndex: i, prompt, goal, anchor, keyPoints, pipOpening });
  }
  return { cards }; // missing slots are filled from templates on the client
}
