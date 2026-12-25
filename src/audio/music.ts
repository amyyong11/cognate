// Peaceful background music, generated live with the Web Audio API: no audio files to
// download or license. Each track is a slow chord loop (soft pads and a quiet bass) with
// a gentle melody improvised over it, so it never repeats exactly. Everything runs
// through a warm reverb and a soft echo.

export type TrackId = 'meadow' | 'lullaby' | 'pond';

export interface TrackInfo {
  id: TrackId;
  name: string;
  blurb: string;
}

export const TRACKS: TrackInfo[] = [
  { id: 'meadow', name: 'Meadow morning', blurb: 'Warm pads and a light plucked tune' },
  { id: 'lullaby', name: 'Music box lullaby', blurb: 'Soft bells in a slow waltz' },
  { id: 'pond', name: 'Starry pond', blurb: 'Dreamy chords and distant chimes' },
];

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** The instruments a track plays, all scheduled at an exact audio time. */
interface Instruments {
  pad(notes: number[], t: number, dur: number, level?: number): void;
  pluck(note: number, t: number, vel?: number): void;
  bell(note: number, t: number, vel?: number): void;
  bass(note: number, t: number, dur: number): void;
}

interface TrackDef {
  bpm: number;
  /** Steps per beat (2 = eighth notes). */
  stepsPerBeat: number;
  chords: number[][];
  /** Beats each chord lasts. */
  beatsPerChord: number;
  play(step: number, t: number, chord: number[], chordStep: number, ins: Instruments, stepDur: number): void;
}

/** A melody that wanders by small steps over a scale, so it sounds sung rather than random. */
function walker(scale: number[]) {
  let i = Math.floor(scale.length / 2);
  return () => {
    i = Math.max(0, Math.min(scale.length - 1, i + pick([-2, -1, -1, 0, 1, 1, 2])));
    return scale[i];
  };
}

const meadowTune = walker([67, 69, 72, 74, 76, 79, 81, 84]); // C major pentatonic
const lullabyTune = walker([77, 79, 81, 84, 86, 89]); // F major pentatonic
const pondTune = walker([74, 76, 78, 81, 83, 86, 88]); // D major pentatonic

const DEFS: Record<TrackId, TrackDef> = {
  meadow: {
    bpm: 72,
    stepsPerBeat: 2,
    beatsPerChord: 8,
    chords: [
      [48, 55, 60, 64], // C
      [45, 52, 57, 60], // Am
      [41, 48, 53, 57], // F
      [43, 50, 55, 59], // G
    ],
    play(step, t, chord, cs, ins, sd) {
      if (cs === 0) ins.pad(chord.slice(1), t, sd * 16);
      if (cs % 8 === 0) ins.bass(chord[0] - 12, t, sd * 7);
      const onBeat = step % 2 === 0;
      if (Math.random() < (onBeat ? 0.42 : 0.16)) ins.pluck(meadowTune(), t, onBeat ? 0.9 : 0.6);
    },
  },
  lullaby: {
    bpm: 84,
    stepsPerBeat: 1,
    beatsPerChord: 6, // two bars of 3/4
    chords: [
      [53, 57, 60], // F
      [50, 53, 57], // Dm
      [46, 50, 53], // Bb
      [48, 52, 55], // C
    ],
    play(step, t, chord, cs, ins, sd) {
      if (cs === 0) ins.pad(chord, t, sd * 6, 0.5);
      if (cs % 3 === 0) ins.bass(chord[0] - 12, t, sd * 2.5);
      // a waltz: the chord rocking up on beats 2 and 3, a tune on top
      const beat = cs % 3;
      if (beat === 0) ins.bell(Math.random() < 0.7 ? lullabyTune() : chord[0] + 24, t, 0.9);
      else ins.bell(chord[beat] + 12, t, 0.38);
      if (beat === 2 && Math.random() < 0.3) ins.bell(lullabyTune(), t + sd / 2, 0.5);
    },
  },
  pond: {
    bpm: 54,
    stepsPerBeat: 2,
    beatsPerChord: 8,
    chords: [
      [50, 57, 61, 66], // Dmaj7
      [43, 55, 59, 62, 66], // Gmaj7
      [47, 54, 57, 62], // Bm7
      [45, 52, 57, 59, 64], // Aadd9
    ],
    play(step, t, chord, cs, ins, sd) {
      if (cs === 0) {
        ins.pad(chord.slice(1), t, sd * 16, 1.25);
        ins.bass(chord[0] - 12, t, sd * 15);
      }
      if (Math.random() < (step % 4 === 0 ? 0.3 : 0.1)) ins.bell(pondTune(), t, 0.55);
    },
  },
};

/** A long soft reverb tail, made from decaying noise (no impulse file needed). */
function makeReverb(ctx: AudioContext, seconds = 3.2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  const conv = ctx.createConvolver();
  conv.buffer = buf;
  return conv;
}

class MusicEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode; // send into the reverb and echo
  private volume = 0.5;
  private current: { id: TrackId; bus: GainNode; timer: number } | null = null;

  private ensure() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.level();
    this.master.connect(ctx.destination);

    // Reverb and a soft, darkened echo, both fed from the fx send.
    this.fx = ctx.createGain();
    const reverb = makeReverb(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.fx.connect(reverb).connect(wet).connect(this.master);
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2200;
    this.fx.connect(delay).connect(tone).connect(fb).connect(delay);
    const echo = ctx.createGain();
    echo.gain.value = 0.25;
    tone.connect(echo).connect(this.master);
    return ctx;
  }

  /** Volume 0..1 mapped onto a gentle curve; full volume is still quiet background. */
  private level() {
    return Math.pow(this.volume, 1.6) * 0.9;
  }

  /** A track chosen before the page has had a click (a saved choice after reload). */
  private pending: TrackId | null = null;

  /**
   * Browsers only allow sound after a click or key press. Until then, remember the
   * track and start it on the first one (without creating the audio engine early,
   * which makes the browser log a warning).
   */
  private waitForGesture(id: TrackId) {
    const first = this.pending === null;
    this.pending = id;
    if (!first) return;
    const start = () => {
      window.removeEventListener('pointerdown', start, true);
      window.removeEventListener('keydown', start, true);
      const p = this.pending;
      this.pending = null;
      if (p) this.play(p);
    };
    window.addEventListener('pointerdown', start, true);
    window.addEventListener('keydown', start, true);
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.1);
  }

  /** Crossfade to a track, or fade out with null. */
  play(id: TrackId | null) {
    const activated = navigator.userActivation?.hasBeenActive ?? true;
    if (!this.ctx && !activated) {
      if (id) this.waitForGesture(id);
      else this.pending = null;
      return;
    }
    if (id === (this.current?.id ?? null)) return;
    if (this.current) this.fadeOut(this.current);
    this.current = null;
    if (!id) return;

    const ctx = this.ensure();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.5);
    bus.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    bus.connect(send).connect(this.fx);

    const def = DEFS[id];
    const ins = this.instruments(ctx, bus);
    const stepDur = 60 / def.bpm / def.stepsPerBeat;
    const stepsPerChord = def.beatsPerChord * def.stepsPerBeat;
    let step = 0;
    let next = ctx.currentTime + 0.15;
    // Look-ahead scheduler: every 50 ms, queue the notes due in the next 300 ms.
    const tick = () => {
      while (next < ctx.currentTime + 0.3) {
        const chordIdx = Math.floor(step / stepsPerChord) % def.chords.length;
        def.play(step, next, def.chords[chordIdx], step % stepsPerChord, ins, stepDur);
        step++;
        next += stepDur;
      }
    };
    tick();
    const timer = window.setInterval(tick, 50);
    this.current = { id, bus, timer };
  }

  private fadeOut({ bus, timer }: { bus: GainNode; timer: number }) {
    clearInterval(timer);
    const ctx = this.ctx!;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);
    setTimeout(() => bus.disconnect(), 1800);
  }

  private instruments(ctx: AudioContext, out: GainNode): Instruments {
    const env = (t: number, peak: number, attack: number, hold: number, release: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + attack + hold);
      g.gain.linearRampToValueAtTime(0, t + attack + hold + release);
      return g;
    };
    const osc = (type: OscillatorType, f: number, t: number, stop: number, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      o.start(t);
      o.stop(stop);
      return o;
    };
    return {
      pad(notes, t, dur, level = 1) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 850;
        filter.Q.value = 0.4;
        const release = 2.4;
        const g = env(t, 0.045 * level, Math.min(1.6, dur / 3), Math.max(0, dur - 1.6), release);
        filter.connect(g).connect(out);
        const end = t + dur + release + 0.1;
        for (const n of notes) {
          osc('triangle', freq(n), t, end, -7).connect(filter);
          osc('sine', freq(n), t, end, 7).connect(filter);
        }
      },
      pluck(note, t, vel = 1) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.09 * vel, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3200, t);
        lp.frequency.exponentialRampToValueAtTime(700, t + 1.2);
        lp.connect(g).connect(out);
        osc('triangle', freq(note), t, t + 1.9).connect(lp);
        const o2 = ctx.createGain();
        o2.gain.value = 0.25;
        osc('sine', freq(note) * 2, t, t + 1.9).connect(o2).connect(lp);
      },
      bell(note, t, vel = 1) {
        // a sine with a quiet inharmonic partial: music box / chime
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.075 * vel, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
        g.connect(out);
        osc('sine', freq(note), t, t + 2.7).connect(g);
        const p = ctx.createGain();
        p.gain.setValueAtTime(0.18, t);
        p.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
        osc('sine', freq(note) * 2.76, t, t + 0.7).connect(p).connect(g);
      },
      bass(note, t, dur) {
        const g = env(t, 0.07, 0.08, Math.max(0, dur - 0.6), 0.6);
        g.connect(out);
        osc('sine', freq(note), t, t + dur + 0.2).connect(g);
      },
    };
  }
}

export const music = new MusicEngine();

// Dev only: lets the browser console (and tests) reach the live engine.
if (import.meta.env.DEV) (window as unknown as { __music: MusicEngine }).__music = music;
