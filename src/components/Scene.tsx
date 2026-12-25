import type { CSSProperties, ReactNode } from 'react';
import type { GrowthStage } from '../../shared/types';
import { STAGE_NAMES } from '../learning/config';
import { StageIcon } from './icons';

/** Gold specks drifting up like pollen or fireflies: [left %, top %, size px, duration s, delay s]. */
const SPECKS: [number, number, number, number, number][] = [
  [8, 62, 5, 11, 0],
  [17, 38, 4, 14, 3.5],
  [29, 70, 6, 12, 7],
  [41, 30, 3, 15, 1.5],
  [58, 66, 5, 13, 5],
  [67, 34, 4, 16, 9],
  [76, 58, 6, 12, 2.5],
  [88, 40, 4, 14, 6.5],
  [94, 68, 3, 11, 4],
  [50, 50, 4, 17, 11],
];

/** A round-topped tree silhouette, drawn in a 100×160 box with the trunk at the bottom. */
function Tree({ className, tone }: { className: string; tone: string }) {
  return (
    <svg className={'backdrop__tree ' + className} viewBox="0 0 100 160" aria-hidden="true">
      <rect x="45" y="100" width="10" height="60" rx="3" fill={tone} />
      <circle cx="50" cy="62" r="40" fill={tone} />
      <circle cx="26" cy="86" r="24" fill={tone} />
      <circle cx="74" cy="84" r="26" fill={tone} />
      <circle cx="50" cy="30" r="26" fill={tone} />
    </svg>
  );
}

/**
 * The meadow behind Rosy, back to front: sky with a warm sun glow, faded far hills,
 * nearer hills, trees at the edges, grass in front, and slow gold specks drifting up.
 */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <span className="backdrop__sun" />
      <svg className="backdrop__hills" viewBox="0 0 1000 300" preserveAspectRatio="none">
        <path d="M0 120 C120 70 240 80 360 110 S600 60 760 95 S920 120 1000 90 V300 H0 Z" fill="var(--hill-far)" />
        <path d="M0 175 C160 130 300 150 450 170 S720 125 860 150 S960 165 1000 150 V300 H0 Z" fill="var(--hill-mid)" />
      </svg>
      <Tree className="backdrop__tree--l1" tone="var(--tree-far)" />
      <Tree className="backdrop__tree--l2" tone="var(--tree-near)" />
      <Tree className="backdrop__tree--r1" tone="var(--tree-far)" />
      <Tree className="backdrop__tree--r2" tone="var(--tree-near)" />
      <svg className="backdrop__grass" viewBox="0 0 1000 120" preserveAspectRatio="none">
        <path d="M0 50 C200 20 380 40 520 46 S820 24 1000 40 V120 H0 Z" fill="var(--hill-1)" />
        <path d="M0 84 C220 64 420 80 600 82 S860 70 1000 76 V120 H0 Z" fill="var(--hill-2)" />
      </svg>
      <div className="specks">
        {SPECKS.map(([x, y, size, dur, delay], i) => (
          <i
            key={i}
            style={{ left: `${x}%`, top: `${y}%`, width: size, height: size, animationDuration: `${dur}s`, animationDelay: `-${delay}s` } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

/** The grassy mound Rosy stands on. */
function Mound() {
  return (
    <svg className="hero__mound" viewBox="0 0 320 80" aria-hidden="true">
      <ellipse cx="160" cy="50" rx="156" ry="30" fill="var(--hill-2)" />
      <ellipse cx="160" cy="44" rx="150" ry="26" fill="var(--hill-1)" />
      <ellipse cx="150" cy="36" rx="110" ry="12" fill="#5cc193" opacity="0.6" />
      {[40, 78, 236, 274].map((x, i) => (
        <path key={x} d={`M${x} ${i % 2 ? 40 : 46} l4 -13 l4 13 l4 -10 l3 10`} stroke="#7fd6aa" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/**
 * Evolution meter: one icon per stage along a gold track, the current one glowing,
 * and underneath what the next stage needs (so growth is clearly tied to depth).
 */
export function EvolutionMeter({ stage, goal }: { stage: GrowthStage; goal: { next: string; needs: string } | null }) {
  return (
    <div className="evo-meter">
      <ol className="evo-meter__track" aria-label={`Growth stage: ${STAGE_NAMES[stage - 1]}`} style={{ '--evo-frac': (stage - 1) / (STAGE_NAMES.length - 1) } as CSSProperties}>
        {STAGE_NAMES.map((name, i) => {
          const s = (i + 1) as GrowthStage;
          return (
            <li key={name} className={'evo-meter__stage' + (s === stage ? ' is-current' : s < stage ? ' is-past' : '')} title={name}>
              <StageIcon stage={s} />
              <span className="sr-only">
                {name}
                {s === stage ? ' (now)' : ''}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="evo-meter__next">
        {goal ? (
          <>
            Next: <b>{goal.next}</b>, {goal.needs}
          </>
        ) : (
          <>
            <b>{STAGE_NAMES[stage - 1]}</b>: final form reached!
          </>
        )}
      </p>
    </div>
  );
}

export function SpeechBox({ text }: { text: string }) {
  return (
    <div className="speech" role="status" aria-live="polite">
      <span className="speech__who">Rosy says…</span>
      <p className="speech__text" key={text}>
        {text}
      </p>
    </div>
  );
}

/**
 * The whole screen is Rosy's meadow. Rosy stands on her mound in the middle with her
 * speech bubble beside her; the stats window floats on the left, the evolution meter
 * top-right, and the dock (cards, chat or growth preview) is a window along the bottom.
 */
export function World({
  stage,
  goal,
  pip,
  speech,
  banner,
  stats,
  dock,
  chat = false,
}: {
  stage: GrowthStage;
  goal: { next: string; needs: string } | null;
  pip: ReactNode;
  speech?: ReactNode;
  banner?: string | null;
  stats: ReactNode;
  dock: ReactNode;
  chat?: boolean;
}) {
  return (
    <div className={'world' + (chat ? ' world--chat' : '')}>
      <Backdrop />
      <EvolutionMeter stage={stage} goal={goal} />
      <div className="world__stats">{stats}</div>
      <section className="world__center" aria-label="Rosy's meadow">
        <div className="world__hero">
          <div className="hero">
            {banner && (
              <div className="evolve-banner" role="status">
                {banner}
              </div>
            )}
            <span className="hero__halo" aria-hidden="true" />
            <Mound />
            {pip}
            <span className="hero__nametag">Rosy</span>
            {speech && <div className="hero__speech">{speech}</div>}
          </div>
        </div>
        <div className="world__dock">{dock}</div>
      </section>
    </div>
  );
}
