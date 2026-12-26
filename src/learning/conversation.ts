// Code, not the LLM, decides Rosy's next move. Pure functions, unit-tested.
import { PROBE_TYPES, type Evaluation, type KeyPoint, type Level, type PipMove, type ProbeType } from '../../shared/types';
import { CONVERSATION } from './config';

export interface ConversationState {
  probesUsed: number;
  lastProbeType: ProbeType | null;
  whyHowUsed: boolean;
  /** Rosy has retold the idea once ("Did I get it right?"); after that the chat just flows. */
  teachBackDone: boolean;
  /** Student messages so far, including the one just evaluated. */
  studentTurns: number;
  /** Where the probe rotation starts for this card (varies the probe types across cards). */
  probeOffset: number;
  /** Probe types this card may use (default: all). Recall cards skip the applied ones. */
  probeTypes?: ProbeType[];
}

/** Recall cards are plain definition questions: no examples or what-ifs to work through. */
export const RECALL_PROBES: ProbeType[] = ['define', 'contrast'];

export function initialConversation(seed = 0, level?: Level): ConversationState {
  const types = level === 'recall' ? RECALL_PROBES : PROBE_TYPES;
  return {
    ...(level === 'recall' ? { probeTypes: RECALL_PROBES } : {}),
    probesUsed: 0,
    lastProbeType: null,
    whyHowUsed: false,
    teachBackDone: false,
    studentTurns: 0,
    probeOffset: Math.abs(Math.trunc(seed)) % types.length,
  };
}

/** Small stable hash so each card gets its own probe starting point. */
export const seedFrom = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);

export interface MoveDecision {
  move: PipMove;
  /** The key point the move is about (first missing one), if any. */
  target: KeyPoint | null;
  /** Key points not covered yet, in card order. */
  missing: KeyPoint[];
  state: ConversationState;
}

/**
 * Next probe type: rotate through PROBE_TYPES starting after the last one used
 * (or at the card's offset), never the same type twice in a row, why/how at most once.
 */
export function nextProbeType(
  state: Pick<ConversationState, 'lastProbeType' | 'whyHowUsed' | 'probeOffset' | 'probeTypes'>,
): ProbeType {
  const types = state.probeTypes ?? PROBE_TYPES;
  const n = types.length;
  const start = state.lastProbeType ? types.indexOf(state.lastProbeType) + 1 : state.probeOffset;
  for (let i = 0; i < n; i++) {
    const t = types[(start + i) % n];
    if (t === state.lastProbeType) continue;
    if (t === 'whyHow' && state.whyHowUsed) continue;
    return t;
  }
  return types[0];
}

/**
 * Decide Rosy's next move from the latest evaluation. The card is an open discussion:
 * Rosy never ends it (the student does, with "I'm done teaching"; see closingMove).
 * The first rule that applies wins:
 *  1. off topic → steer back to the anchor
 *  2. misconception → echo it, applied to the anchor
 *  3. key points missing and probes left → probe the first missing point
 *  4. all key points covered, not retold yet → teach-back ("Did I get it right?")
 *  5. otherwise → discuss: respond to whatever the student said, wondering about
 *     what's still missing only where it fits
 */
export function nextMove(
  ev: Evaluation,
  state: ConversationState,
  keyPoints: KeyPoint[],
  limits = CONVERSATION,
): MoveDecision {
  const covered = new Set(ev.covered);
  const missing = keyPoints.filter((k) => !covered.has(k.id));
  const target = missing[0] ?? null;
  const decide = (move: PipMove, next: ConversationState = state): MoveDecision => ({ move, target, missing, state: next });

  if (ev.offTopic) return decide({ kind: 'steer' });
  if (ev.misconception) return decide({ kind: 'echo', misconception: ev.misconception });
  if (missing.length > 0 && state.probesUsed < limits.maxProbes) {
    const probeType = nextProbeType(state);
    return decide({ kind: 'probe', probeType }, {
      ...state,
      probesUsed: state.probesUsed + 1,
      lastProbeType: probeType,
      whyHowUsed: state.whyHowUsed || probeType === 'whyHow',
    });
  }
  if (missing.length === 0 && !state.teachBackDone) return decide({ kind: 'teachBack' }, { ...state, teachBackDone: true });
  return decide({ kind: 'discuss' });
}

/** Rosy's last line when the student ends the card: thanks if she learned it all, else wrap. */
export function closingMove(keyPoints: KeyPoint[], covered: string[]): PipMove {
  return keyPoints.every((k) => covered.includes(k.id)) ? { kind: 'close' } : { kind: 'wrap' };
}
