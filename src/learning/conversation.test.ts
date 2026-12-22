import { describe, expect, it } from 'vitest';
import type { Evaluation, KeyPoint, ProbeType } from '../../shared/types';
import { initialConversation, nextMove, nextProbeType, type ConversationState } from './conversation';

const KP: KeyPoint[] = [
  { id: 'kp1', label: 'why rereading felt like enough', detail: 'familiarity is not recall' },
  { id: 'kp2', label: 'what Maya should do instead', detail: 'self-quizzing' },
  { id: 'kp3', label: 'why that works better', detail: 'retrieval strengthens memory' },
];

const ev = (over: Partial<Evaluation> = {}): Evaluation => ({
  covered: [],
  misconception: null,
  offTopic: false,
  depth_score: 1,
  missing_note: null,
  ...over,
});

const state = (over: Partial<ConversationState> = {}): ConversationState => ({
  ...initialConversation(0),
  studentTurns: 1,
  ...over,
});

describe('nextMove rules', () => {
  it('1. off topic → steer, even when there is also a misconception', () => {
    const d = nextMove(ev({ offTopic: true, misconception: 'x' }), state(), KP);
    expect(d.move).toEqual({ kind: 'steer' });
    expect(d.ends).toBe(false);
    expect(d.state.probesUsed).toBe(0); // steering doesn't spend a probe
  });

  it('2. misconception → echo it', () => {
    const d = nextMove(ev({ misconception: 'rereading more fixes it' }), state(), KP);
    expect(d.move).toEqual({ kind: 'echo', misconception: 'rereading more fixes it' });
    expect(d.ends).toBe(false);
  });

  it('2. misconception wins over teach-back when everything is covered', () => {
    const d = nextMove(ev({ covered: ['kp1', 'kp2', 'kp3'], misconception: 'm' }), state(), KP);
    expect(d.move.kind).toBe('echo');
  });

  it('3. missing points → probe the FIRST missing key point and count the probe', () => {
    const d = nextMove(ev({ covered: ['kp1'] }), state(), KP);
    expect(d.move.kind).toBe('probe');
    expect(d.target?.id).toBe('kp2');
    expect(d.missing.map((k) => k.id)).toEqual(['kp2', 'kp3']);
    expect(d.state.probesUsed).toBe(1);
    expect(d.ends).toBe(false);
  });

  it('4. all covered → teach-back, and marks it pending', () => {
    const d = nextMove(ev({ covered: ['kp3', 'kp1', 'kp2'] }), state({ probesUsed: 3 }), KP);
    expect(d.move).toEqual({ kind: 'teachBack' });
    expect(d.target).toBeNull();
    expect(d.state.teachBackPending).toBe(true);
    expect(d.ends).toBe(false);
  });

  it('0. after a teach-back the next student message closes the card', () => {
    const d = nextMove(ev({ covered: ['kp1', 'kp2', 'kp3'] }), state({ teachBackPending: true }), KP);
    expect(d.move).toEqual({ kind: 'close' });
    expect(d.ends).toBe(true);
    expect(d.state.teachBackPending).toBe(false);
  });

  it('0. close still applies if the student corrected Rosy with a misconception or went off topic', () => {
    expect(nextMove(ev({ misconception: 'm' }), state({ teachBackPending: true }), KP).move.kind).toBe('close');
    expect(nextMove(ev({ offTopic: true }), state({ teachBackPending: true }), KP).move.kind).toBe('close');
  });

  it('5. three probes used with points missing → wrap and end, reporting what is missing', () => {
    const d = nextMove(ev({ covered: ['kp1'] }), state({ probesUsed: 3, lastProbeType: 'contrast' }), KP);
    expect(d.move).toEqual({ kind: 'wrap' });
    expect(d.ends).toBe(true);
    expect(d.missing.map((k) => k.id)).toEqual(['kp2', 'kp3']);
  });

  it('hard turn cap: wraps an endless off-topic / misconception loop', () => {
    expect(nextMove(ev({ offTopic: true }), state({ studentTurns: 6 }), KP).move.kind).toBe('wrap');
    expect(nextMove(ev({ misconception: 'm' }), state({ studentTurns: 6 }), KP).ends).toBe(true);
  });

  it('hard turn cap does not cut off a teach-back when everything is covered', () => {
    const d = nextMove(ev({ covered: ['kp1', 'kp2', 'kp3'] }), state({ studentTurns: 6 }), KP);
    expect(d.move.kind).toBe('teachBack');
  });

  it('unknown ids in covered are ignored', () => {
    const d = nextMove(ev({ covered: ['kp9', 'kp1', 'kp2'] }), state(), KP);
    expect(d.target?.id).toBe('kp3');
  });
});

describe('probe rotation', () => {
  /** Run probes back to back (as if the student keeps leaving things out). */
  const probeSequence = (s: ConversationState, maxProbes: number) => {
    const types: ProbeType[] = [];
    for (let i = 0; i < maxProbes; i++) {
      const d = nextMove(ev(), s, KP, { maxProbes, maxStudentTurns: 99 });
      if (d.move.kind !== 'probe') break;
      types.push(d.move.probeType);
      s = d.state;
    }
    return types;
  };

  it('starts at the card offset and rotates in order', () => {
    expect(probeSequence(state({ probeOffset: 0 }), 3)).toEqual(['example', 'predict', 'contrast']);
    expect(probeSequence(state({ probeOffset: 2 }), 3)).toEqual(['contrast', 'define', 'whyHow']);
  });

  it('never uses the same type twice in a row, over a long run', () => {
    for (let offset = 0; offset < 5; offset++) {
      const seq = probeSequence(state({ probeOffset: offset }), 12);
      expect(seq).toHaveLength(12);
      seq.slice(1).forEach((t, i) => expect(t).not.toBe(seq[i]));
    }
  });

  it('uses why/how at most once per card', () => {
    for (let offset = 0; offset < 5; offset++) {
      const seq = probeSequence(state({ probeOffset: offset }), 12);
      expect(seq.filter((t) => t === 'whyHow').length).toBeLessThanOrEqual(1);
    }
  });

  it('skips why/how once used, even when it is next in line', () => {
    expect(nextProbeType({ lastProbeType: 'define', whyHowUsed: true, probeOffset: 0 })).toBe('example');
    expect(nextProbeType({ lastProbeType: 'define', whyHowUsed: false, probeOffset: 0 })).toBe('whyHow');
  });

  it('a new card starts fresh', () => {
    const s = initialConversation(4);
    expect(s).toMatchObject({ probesUsed: 0, lastProbeType: null, whyHowUsed: false, teachBackPending: false, probeOffset: 4 });
    expect(nextProbeType(s)).toBe('whyHow');
  });
});
