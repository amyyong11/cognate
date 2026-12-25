// Browser → our server. The API key never reaches the browser.
import { templatePipLine } from '../../shared/pipLines';
import type {
  EvaluateRequest,
  Evaluation,
  HandRequest,
  HandResponse,
  ReplyRequest,
  TopicRequest,
  TopicResponse,
} from '../../shared/types';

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
export async function writeHand(req: HandRequest): Promise<HandResponse> {
  try {
    return await post<HandResponse>('/api/hand', req, 90000);
  } catch (err) {
    console.warn('hand failed, using templates', err);
    return { cards: [] };
  }
}

/** Never throws: on failure nothing new is counted, so code probes the first missing point. */
export async function evaluate(req: EvaluateRequest): Promise<Evaluation> {
  try {
    return await post<Evaluation>('/api/teach/evaluate', req);
  } catch (err) {
    console.warn('evaluate failed, using fallback', err);
    return { covered: [], misconception: null, offTopic: false, depth_score: 0, missing_note: null };
  }
}

/** Never throws: falls back to a template line for the move. */
export async function reply(req: ReplyRequest): Promise<string> {
  try {
    return (await post<{ pip_reply: string }>('/api/teach/reply', req, 30000)).pip_reply;
  } catch (err) {
    console.warn('reply failed, using template', err);
    return templatePipLine(req);
  }
}
