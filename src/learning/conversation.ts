// Code, not the LLM, decides Rosy's next move. Pure functions, unit-tested.
import { PROBE_TYPES, type Evaluation, type KeyPoint, type PipMove, type ProbeType } from '../../shared/types';
import { CONVERSATION } from './config';

export interface ConversationState {
  probesUsed: number;
  lastProbeType: ProbeType | null;
  whyHowUsed: boolean;
  teachBackPending: boolean;
  /** Student messages so far, including the one just evaluated. */
  studentTurns: number;
  /** Where the probe rotation starts for this card (varies the probe types across cards). */
  probeOffset: number;
}

export function initialConversation(seed = 0): ConversationState {
  return {
    probesUsed: 0,
    lastProbeType: null,
    whyHowUsed: false,
    teachBackPending: false,
    studentTurns: 0,
    probeOffset: Math.abs(Math.trunc(seed)) % PROBE_TYPES.length,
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
  /** True when this move is Rosy's last message for the card. */
  ends: boolean;
  state: ConversationState;
}

/**
 * Next probe type: rotate through PROBE_TYPES starting after the last one used
 * (or at the card's offset), never the same type twice in a row, why/how at most once.
 */
export function nextProbeType(state: Pick<ConversationState, 'lastProbeType' | 'whyHowUsed' | 'probeOffset'>): ProbeType {
  const n = PROBE_TYPES.length;
  const start = state.lastProbeType ? PROBE_TYPES.indexOf(state.lastProbeType) + 1 : state.probeOffset;
  for (let i = 0; i < n; i++) {
    const t = PROBE_TYPES[(start + i) % n];
    if (t === state.lastProbeType) continue;
    if (t === 'whyHow' && state.whyHowUsed) continue;
    return t;
  }
  return 'example'; // unreachable with ≥ 3 probe types
}

/**
 * Decide Rosy's next move from the latest evaluation. The first rule that applies wins:
 *  0. a teach-back is pending → close (the student's reply confirmed or corrected it; card ends)
 *  0b. hard turn cap reached with points still missing → wrap
 *  1. off topic → steer back to the anchor
 *  2. misconception → echo it, applied to the anchor
 *  3. key points missing and probes left → probe the first missing point
 *  4. all key points covered → teach-back ("Did I get it right?")
 *  5. out of probes → wrap (card ends; missing points are saved)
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
  const decide = (move: PipMove, ends: boolean, next: ConversationState = state): MoveDecision => ({
    move,
    target,
    missing,
    ends,
    state: next,
  });

  if (state.teachBackPending) return decide({ kind: 'close' }, true, { ...state, teachBackPending: false });
  if (missing.length > 0 && state.studentTurns >= limits.maxStudentTurns) return decide({ kind: 'wrap' }, true);
  if (ev.offTopic) return decide({ kind: 'steer' }, false);
  if (ev.misconception) return decide({ kind: 'echo', misconception: ev.misconception }, false);
  if (missing.length > 0 && state.probesUsed < limits.maxProbes) {
    const probeType = nextProbeType(state);
    return decide({ kind: 'probe', probeType }, false, {
      ...state,
      probesUsed: state.probesUsed + 1,
      lastProbeType: probeType,
      whyHowUsed: state.whyHowUsed || probeType === 'whyHow',
    });
  }
  if (missing.length === 0) return decide({ kind: 'teachBack' }, false, { ...state, teachBackPending: true });
  return decide({ kind: 'wrap' }, true);
}
