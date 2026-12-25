import '@google/model-viewer';
import type { ModelViewerElement } from '@google/model-viewer';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type AnimationEvent, type Ref } from 'react';
import type { GrowthStage } from '../../shared/types';
import { MAX_STAGE, stageModel } from '../learning/config';
import { SparkleBurst } from '../components/SparkleBurst';
import { useReducedMotion } from './useReducedMotion';
import './pip.css';

export type PipAnim = 'idle' | 'hop' | 'think';

export interface PipHandle {
  /**
   * `idle` and `think` loop until changed; `hop` plays once and then returns to the
   * looping one (or to `after`, e.g. hop when a reply lands, then back to idle).
   */
  play(anim: PipAnim, after?: 'idle' | 'think'): void;
  /** Glow → silhouette → swap model → pop back with sparkles. Resolves when done (~2 s). */
  evolve(next: GrowthStage): Promise<void>;
}

const CLIP: Record<PipAnim, string> = { idle: 'Idle', hop: 'Hop', think: 'Think' };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const FOV_DEG = 30;
/** Three-quarter view: the camera swings round so Rosy faces the viewer's right (toward
 * the speech bubble), and sits a touch low so she looks proud, like a battle pose. */
const AZIMUTH_DEG = -30;
const POLAR_DEG = 82;

/**
 * The stage models have very different shapes (a compact egg vs. a Guardian with
 * huge wings), so model-viewer's sphere-based "112%" framing makes some tiny.
 * Instead, fit the camera to each model's height/width: feet just above the bottom
 * edge and ~20% headroom on top for hops. Viewed three-quarter on and fixed.
 */
function frameModel(mv: ModelViewerElement) {
  const c = mv.getBoundingBoxCenter();
  const d = mv.getDimensions();
  const tan = Math.tan(((FOV_DEG / 2) * Math.PI) / 180);
  const aspect = mv.clientWidth / Math.max(1, mv.clientHeight);
  // The box as seen from the camera's angle: width and depth mix as it swings round.
  const a = (AZIMUTH_DEG * Math.PI) / 180;
  const w = Math.abs(d.x * Math.cos(a)) + Math.abs(d.z * Math.sin(a));
  const depth = Math.abs(d.x * Math.sin(a)) + Math.abs(d.z * Math.cos(a));
  const fitH = (d.y * 1.24) / 2 / tan;
  const fitW = (w * 1.04) / 2 / (tan * aspect);
  const dist = Math.max(fitH, fitW) + depth / 2;
  // Visible half-height at the target (the model's centre), so the floor lands at the same
  // spot in the box for every stage, however deep the model is: Rosy's hooves then sit on
  // the grass line the hero draws in front of her.
  const half = dist * tan;
  const floor = c.y - d.y / 2;
  mv.cameraTarget = `${c.x}m ${floor + half * 0.86}m ${c.z}m`;
  mv.cameraOrbit = `${AZIMUTH_DEG}deg ${POLAR_DEG}deg ${dist}m`;
  mv.jumpCameraToGoal();
}

export function Pip({ stage, ref }: { stage: GrowthStage; ref?: Ref<PipHandle> }) {
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const mvRef = useRef<ModelViewerElement>(null);
  const [shown, setShown] = useState<GrowthStage>(stage);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const baseRef = useRef<'idle' | 'think'>('idle'); // the looping state hop returns to
  const currentRef = useRef<PipAnim>('idle');
  const [cssAnim, setCssAnim] = useState<PipAnim | null>(null); // CSS fallback when the clip is missing
  const [evo, setEvo] = useState<null | 'out' | 'in'>(null);
  const [burstKey, setBurstKey] = useState(0);
  const evolvingRef = useRef(false);
  const loadWaiter = useRef<(() => void) | null>(null);

  // Follow the stage prop directly (topic switch, debug) unless an evolve is driving the swap.
  useEffect(() => {
    if (!evolvingRef.current && stage !== shown) setShown(stage);
  }, [stage, shown]);

  const play = useCallback(async (requested: PipAnim, after?: 'idle' | 'think') => {
    const mv = mvRef.current;
    if (!mv) return;
    let anim = requested;
    if (anim !== 'hop') baseRef.current = anim;
    else if (after) baseRef.current = after;
    if (reducedRef.current && anim === 'hop') anim = baseRef.current; // no jumping
    currentRef.current = anim;

    if (reducedRef.current && anim === 'idle') {
      mv.pause();
      setCssAnim(null);
      return;
    }
    if (mv.availableAnimations.includes(CLIP[anim])) {
      setCssAnim(null);
      mv.animationName = CLIP[anim];
      await mv.updateComplete;
      mv.play({ repetitions: anim === 'hop' ? 1 : Infinity, pingpong: false });
    } else {
      mv.pause();
      setCssAnim(anim);
    }
  }, []);

  // Model loaded (first time and after every src swap).
  useEffect(() => {
    const mv = mvRef.current;
    if (!mv) return;
    const onLoad = () => {
      frameModel(mv);
      play(baseRef.current);
      loadWaiter.current?.();
      loadWaiter.current = null;
    };
    const onFinished = () => {
      if (currentRef.current === 'hop') play(baseRef.current);
    };
    mv.addEventListener('load', onLoad);
    mv.addEventListener('finished', onFinished);
    return () => {
      mv.removeEventListener('load', onLoad);
      mv.removeEventListener('finished', onFinished);
    };
  }, [play]);

  // Re-apply when the reduced-motion preference flips.
  useEffect(() => {
    play(baseRef.current);
  }, [reduced, play]);

  const swapModel = useCallback(async (next: GrowthStage) => {
    const loaded = new Promise<void>((r) => (loadWaiter.current = r));
    setShown(next);
    await Promise.race([loaded, sleep(2500)]);
  }, []);

  const evolve = useCallback(
    async (next: GrowthStage) => {
      if (next === shownRef.current || evolvingRef.current) return;
      evolvingRef.current = true;
      try {
        if (reducedRef.current) {
          await swapModel(next);
          return;
        }
        setEvo('out'); // float up and melt into a bright glow
        await sleep(900);
        await swapModel(next); // hidden behind the glow
        setEvo('in'); // settle out of the glow with sparkles
        setBurstKey((k) => k + 1);
        await sleep(650);
        play('hop'); // a happy hop once the new form is visible
        await sleep(750);
      } finally {
        setEvo(null);
        evolvingRef.current = false;
      }
    },
    [play, swapModel],
  );

  useImperativeHandle(ref, () => ({ play, evolve }), [play, evolve]);

  const onCssAnimEnd = (e: AnimationEvent) => {
    if (e.target === e.currentTarget && cssAnim === 'hop') play(baseRef.current);
  };

  const fallbackClass = cssAnim ? ` pip--css-${cssAnim}${shown === 1 ? ' pip--egg' : ''}` : '';
  const next = shown < MAX_STAGE ? ((shown + 1) as GrowthStage) : null;

  return (
    <div className={'pip' + fallbackClass + (evo ? ` pip--evo-${evo}` : '')}>
      <span className="pip__glow" aria-hidden="true" />
      <div className="pip__motion" onAnimationEnd={onCssAnimEnd}>
        <model-viewer
          ref={mvRef}
          class="pip__model"
          src={stageModel(shown)}
          alt="Rosy the deer"
          camera-orbit={`${AZIMUTH_DEG}deg ${POLAR_DEG}deg 112%`}
          field-of-view={`${FOV_DEG}deg`}
          min-camera-orbit="auto auto 0m"
          max-camera-orbit="auto auto 1000m"
          animation-crossfade-duration="450"
          interaction-prompt="none"
          shadow-intensity="0.5"
          loading="eager"
        />
      </div>
      {evo === 'in' && <SparkleBurst key={burstKey} distance={150} />}
      {/* Preload the next stage so evolving doesn't stall (model-viewer caches by URL). */}
      {next && <model-viewer class="pip__preload" src={stageModel(next)} loading="eager" aria-hidden="true" />}
    </div>
  );
}
