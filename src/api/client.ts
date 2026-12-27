// Browser → our server. The API key never reaches the browser.
// The sample notes never reach the server either: they run on the offline mock, so trying
// the sample can't spend anything from the API key.
import { mockEvaluate } from '../../shared/mock';
import { templatePipLine } from '../../shared/pipLines';
import type {
  EvaluateRequest,
  Evaluation,
  HandCard,
  HandRequest,
  HandResponse,
  ReplyRequest,
  Topic,
  TopicRequest,
  TopicResponse,
} from '../../shared/types';
import bundled from '../content/algorithms.json';

/**
 * The built-in sample (the Algorithms notes). Older saved samples have no flag, so they're
 * also recognised by their pre-written cards and by not coming from the student's notes.
 */
export const isSampleTopic = (t: Pick<Topic, 'sample' | 'deck' | 'sourceText' | 'sourceFileName'>) =>
  !!t.sample || (!t.sourceText && !t.sourceFileName && !!t.deck?.some((c) => c.source === 'bundled'));

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pre-written sample cards for the slots they match; the caller fills the rest from templates. */
function offlineHand(req: HandRequest): HandResponse {
  const used = new Set(req.learner.flatMap((l) => l.usedPrompts));
  const cards: HandCard[] = [];
  req.slots.forEach((s, slotIndex) => {
    const c = bundled.cards.find((b) => b.conceptId === s.conceptId && b.level === s.level && !used.has(b.prompt));
    if (!c) return;
    used.add(c.prompt);
    const { prompt, goal, anchor, keyPoints, pipOpening } = c;
    cards.push({ slotIndex, prompt, goal, anchor, keyPoints, pipOpening });
  });
  return { cards };
}

export class ApiError extends Error {}
/** The student cancelled the request. */
export class CancelledError extends ApiError {}

async function post<T>(url: string, body: unknown, timeoutMs = 60000, signal?: AbortSignal): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const cancel = () => ctrl.abort();
  signal?.addEventListener('abort', cancel);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.status === 413 && !data) {
      // The host refused the upload before it reached the server (Vercel takes about 4.5 MB per request).
      throw new ApiError('That file is too big to send. Try a smaller file (under about 3 MB), or paste the part you\'re studying.');
    }
    if (!res.ok) throw new ApiError((data as { error?: string } | null)?.error ?? `Request failed (${res.status})`);
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (signal?.aborted) throw new CancelledError('Cancelled');
    throw new ApiError(ctrl.signal.aborted ? 'That took too long. Please try again.' : "Can't reach the Cognate server. Is it running?");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/** Throws ApiError with a student-friendly message. */
export const setupTopic = (req: TopicRequest, signal?: AbortSignal) =>
  // Reading a long attached file can take a few minutes.
  post<TopicResponse>('/api/topic', req, req.sourceFile ? 300000 : 120000, signal);

/** Never throws: an empty hand means "use templates". */
export async function writeHand(req: HandRequest, offline = false): Promise<HandResponse> {
  if (offline) return offlineHand(req);
  try {
    return await post<HandResponse>('/api/hand', req, 90000);
  } catch (err) {
    console.warn('hand failed, using templates', err);
    return { cards: [] };
  }
}

/** Never throws: on failure nothing new is counted, so code probes the first missing point. */
export async function evaluate(req: EvaluateRequest, offline = false): Promise<Evaluation> {
  if (offline) {
    await pause(500 + Math.random() * 400); // Rosy "thinks" for a moment, as she would online
    return mockEvaluate(req);
  }
  try {
    return await post<Evaluation>('/api/teach/evaluate', req);
  } catch (err) {
    console.warn('evaluate failed, using fallback', err);
    return { covered: [], misconception: null, misconception_fixed: false, offTopic: false, depth_score: 0, missing_note: null };
  }
}

/** Never throws: falls back to a template line for the move. */
export async function reply(req: ReplyRequest, offline = false): Promise<string> {
  if (offline) {
    await pause(250);
    return templatePipLine(req);
  }
  try {
    return (await post<{ pip_reply: string }>('/api/teach/reply', req, 30000)).pip_reply;
  } catch (err) {
    console.warn('reply failed, using template', err);
    return templatePipLine(req);
  }
}
