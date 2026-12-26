import { describe, expect, it } from 'vitest';
import type { Evaluation, KeyPoint, ProbeType } from '../../shared/types';
import { closingMove, initialConversation, nextMove, nextProbeType, type ConversationState } from './conversation';

const KP: KeyPoint[] = [
  { id: 'kp1', label: 'why rereading felt like enough', detail: 'familiarity is not recall' },
  { id: 'kp2', label: 'what Maya should do instead', detail: 'self-quizzing' },
  { id: 'kp3', label: 'why that works better', detail: 'retrieval strengthens memory' },
];

const ev = (over: Partial<Evaluation> = {}): Evaluation => ({
  covered: [],
  misconception: null,
  misconception_fixed: false,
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
    expect(d.state.probesUsed).toBe(0); // steering doesn't spend a probe
  });

  it('2. misconception → echo it', () => {
    const d = nextMove(ev({ misconception: 'rereading more fixes it' }), state(), KP);
    expect(d.move).toEqual({ kind: 'echo', misconception: 'rereading more fixes it' });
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
  });

  it('4. all covered → teach-back once, and marks it done', () => {
    const d = nextMove(ev({ covered: ['kp3', 'kp1', 'kp2'] }), state({ probesUsed: 3 }), KP);
    expect(d.move).toEqual({ kind: 'teachBack' });
    expect(d.target).toBeNull();
    expect(d.state.teachBackDone).toBe(true);
  });

  it('5. after the teach-back the conversation keeps going (discuss), it never ends on its own', () => {
    const d = nextMove(ev({ covered: ['kp1', 'kp2', 'kp3'] }), state({ teachBackDone: true }), KP);
    expect(d.move).toEqual({ kind: 'discuss' });
  });

  it('5. out of probes with points missing → discuss, still reporting what is missing', () => {
    const d = nextMove(ev({ covered: ['kp1'] }), state({ probesUsed: 3, lastProbeType: 'contrast' }), KP);
    expect(d.move).toEqual({ kind: 'discuss' });
    expect(d.missing.map((k) => k.id)).toEqual(['kp2', 'kp3']);
  });

  it('misconceptions and off-topic replies are still handled after the teach-back', () => {
    expect(nextMove(ev({ misconception: 'm' }), state({ teachBackDone: true }), KP).move.kind).toBe('echo');
    expect(nextMove(ev({ offTopic: true }), state({ teachBackDone: true }), KP).move.kind).toBe('steer');
  });

  it('a long chat never ends by itself', () => {
    expect(nextMove(ev({ offTopic: true }), state({ studentTurns: 40 }), KP).move.kind).toBe('steer');
    expect(nextMove(ev({ covered: ['kp1'] }), state({ studentTurns: 40, probesUsed: 3 }), KP).move.kind).toBe('discuss');
  });

  it('closing: thanks when everything was taught, otherwise wraps up with what is missing', () => {
    expect(closingMove(KP, ['kp1', 'kp2', 'kp3'])).toEqual({ kind: 'close' });
    expect(closingMove(KP, ['kp1'])).toEqual({ kind: 'wrap' });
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
      const d = nextMove(ev(), s, KP, { maxProbes });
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

  it('recall cards only ask what the student means or which of two it is, never examples or what-ifs', () => {
    for (let seed = 0; seed < 5; seed++) {
      const seq = probeSequence(initialConversation(seed, 'recall'), 8);
      expect(new Set(seq)).toEqual(new Set(['define', 'contrast']));
    }
  });

  it('a new card starts fresh', () => {
    const s = initialConversation(4);
    expect(s).toMatchObject({ probesUsed: 0, lastProbeType: null, whyHowUsed: false, teachBackDone: false, probeOffset: 4 });
    expect(nextProbeType(s)).toBe('whyHow');
  });
});
