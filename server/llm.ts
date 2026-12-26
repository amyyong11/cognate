// Thin wrapper around the Anthropic SDK: one structured-JSON call.
import Anthropic from '@anthropic-ai/sdk';

/** Grading, topic setup and card writing: the most capable model. */
export const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-6';
/** Rosy's phrasing (/api/teach/reply): a fast model, since code already chose the move. */
export const FAST_MODEL = process.env.CLAUDE_FAST_MODEL || 'claude-haiku-5-5';

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic()); // reads ANTHROPIC_API_KEY from the environment

export class LLMError extends Error {}

/**
 * Ask Claude for JSON matching `schema`. Returns the raw JSON text; callers validate it.
 * Throws LLMError on refusal / schema failure / truncation; SDK errors propagate.
 */
export async function callJSON(opts: {
  system: string;
  /** Plain text, or content blocks (e.g. an attached document followed by the instructions). */
  user: string | Anthropic.Beta.BetaContentBlockParam[];
  schema: Record<string, unknown>;
  effort: 'low' | 'medium' | 'high';
  maxTokens?: number;
  model?: string;
}): Promise<string> {
  const model = opts.model ?? MODEL;
  // Server-side refusal fallbacks exist for Opus/Sonnet; Haiku has none.
  const fallback: Pick<Anthropic.Beta.MessageCreateParams, 'betas' | 'fallbacks'> = /haiku/.test(model)
    ? {}
    : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  // Streamed so long answers (a deck of up to 20 ideas) don't hit the SDK's non-streaming limit.
  const res = await getClient().beta.messages.stream({
    model,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    messages: [{ role: 'user', content: opts.user }],
    output_config: { effort: opts.effort, format: { type: 'json_schema', schema: opts.schema } },
    // If a safety classifier declines, the API retries on a fallback model in the same call.
    ...fallback,
  }).finalMessage();
  if (res.stop_reason !== 'end_turn') {
    throw new LLMError(`Claude stopped with ${res.stop_reason}`);
  }
  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  if (!text.trim()) throw new LLMError('Empty response');
  return text;
}
