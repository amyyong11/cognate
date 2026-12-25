import type { CSSProperties, ReactNode } from 'react';
import type { GrowthStage } from '../../shared/types';
import { STAGE_NAMES } from '../learning/config';
import { StageIcon } from './icons';
import { Meadow3D } from './Meadow3D';

/** The meadow behind Rosy: a 3D outdoor scene (see src/scene/meadow.ts). */
export function Backdrop({ followPointer = true }: { followPointer?: boolean }) {
  return (
    <div className="backdrop" aria-hidden="true">
      <Meadow3D followPointer={followPointer} />
    </div>
  );
}

/** A soft contact shadow under Rosy, so she sits on the 3D grass. */
export function GroundShadow() {
  return <span className="hero__shadow" aria-hidden="true" />;
}

/**
 * A strip of grass blades drawn in front of Rosy's hooves, in the 3D meadow's colours,
 * so she stands *in* the grass instead of hovering over it. Blades are fixed (seeded)
 * and sway in a few groups at slightly different speeds, like the meadow's wind.
 */
const GRASS_BLADES = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blades: { d: string; group: number; shade: number }[] = [];
  const COUNT = 260;
  for (let i = 0; i < COUNT; i++) {
    // denser in the middle (under her feet), thinning toward the ends
    const u = (i + rnd()) / COUNT;
    const x = 4 + u * 392;
    const centre = 1 - Math.abs(u - 0.5) * 2;
    const h = (26 + rnd() * 32) * (0.6 + 0.4 * centre);
    const w = 1.5 + rnd() * 1.6;
    const lean = (rnd() - 0.5) * 14;
    const tipX = x + lean;
    const tipY = 60 - h;
    const midX = x + lean * 0.35;
    const midY = 60 - h * 0.55;
    blades.push({
      d: `M${(x - w).toFixed(1)} 60 Q${(midX - w * 0.5).toFixed(1)} ${midY.toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q${(midX + w * 0.5).toFixed(1)} ${midY.toFixed(1)} ${(x + w).toFixed(1)} 60Z`,
      group: i % 3,
      shade: rnd(),
    });
  }
  return blades;
})();

export function HeroGrass() {
  return (
    <svg className="hero__grass" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="hero-grass-a" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#174d31" />
          <stop offset="0.55" stopColor="#2f7a46" />
          <stop offset="1" stopColor="#6fb46f" />
        </linearGradient>
        <linearGradient id="hero-grass-b" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#123f28" />
          <stop offset="0.6" stopColor="#276a3d" />
          <stop offset="1" stopColor="#5a9f5e" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((g) => (
        <g key={g} className={`hero__grass-g hero__grass-g--${g}`}>
          {GRASS_BLADES.filter((b) => b.group === g).map((b, i) => (
            <path key={i} d={b.d} fill={b.shade > 0.5 ? 'url(#hero-grass-a)' : 'url(#hero-grass-b)'} />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** Evolution meter: one icon per stage along a gold track, the current one glowing, and its name. */
export function EvolutionMeter({ stage }: { stage: GrowthStage }) {
  return (
    <div className="evo-meter">
      <ol className="evo-meter__track" aria-label={`Growth stage: ${STAGE_NAMES[stage - 1]}`} style={{ '--evo-frac': (stage - 1) / (STAGE_NAMES.length - 1) } as CSSProperties}>
        {STAGE_NAMES.map((name, i) => {
          const s = (i + 1) as GrowthStage;
          return (
            <li key={name} className={'evo-meter__stage' + (s === stage ? ' is-current' : s < stage ? ' is-past' : '')} title={name}>
              <StageIcon stage={s} />
            </li>
          );
        })}
      </ol>
      <span className="evo-meter__name" aria-hidden="true" key={stage}>
        {STAGE_NAMES[stage - 1]}
      </span>
    </div>
  );
}

/** Rosy's speech bubble, beside her. Shows "thinking" dots while she works out a reply. */
export function SpeechBox({ text, thinking = false }: { text: string; thinking?: boolean }) {
  return (
    <div className="speech" role="status" aria-live="polite">
      <span className="speech__who">Rosy says…</span>
      {thinking ? (
        <p className="speech__text speech__text--thinking" key="thinking">
          Hmm, let me think
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      ) : (
        <p className="speech__text" key={text}>
          {text}
        </p>
      )}
    </div>
  );
}

/** The student's last answer, in a bubble on the other side of Rosy. */
export function ReplyBubble({ text }: { text: string }) {
  return (
    <div className="reply">
      <span className="reply__who">You said</span>
      <p className="reply__text" key={text}>
        {text}
      </p>
    </div>
  );
}

/**
 * The whole screen is Rosy's meadow. Rosy stands on her mound in the middle with her
 * speech bubble beside her; the stats window floats on the left, the evolution meter
 * sits top-right, and the dock (cards, chat or growth preview) is a window along the
 * bottom.
 */
export function World({
  meter,
  pip,
  speech,
  reply,
  banner,
  stats,
  dock,
  chat = false,
  stage,
}: {
  /** The evolution meter, top-right of the meadow. */
  meter: ReactNode;
  pip: ReactNode;
  /** Rosy's shown stage: the grown-up forms stand taller in the meadow. */
  stage: number;
  speech?: ReactNode;
  /** The student's side of the conversation, opposite the speech bubble. */
  reply?: ReactNode;
  banner?: { text: string; leaving: boolean } | null;
  stats: ReactNode;
  dock: ReactNode;
  chat?: boolean;
}) {
  return (
    <div className={'world' + (chat ? ' world--chat' : '')}>
      <Backdrop />
      {/* Top row: the evolve banner centred over Rosy, the meter on the right, level. */}
      <div className="world__top">
        {banner && (
          <div className={'evolve-banner' + (banner.leaving ? ' is-leaving' : '')} role="status" key={banner.text}>
            {banner.text}
          </div>
        )}
        <div className="world__meter">{meter}</div>
      </div>
      <div className="world__stats">{stats}</div>
      <section className="world__center" aria-label="Rosy's meadow">
        <div className="world__hero">
          <div className="hero" data-stage={stage}>
            <span className="hero__halo" aria-hidden="true" />
            <GroundShadow />
            {pip}
            <HeroGrass />
            <span className="hero__nametag">Rosy</span>
            {speech && <div className="hero__speech">{speech}</div>}
            {reply && <div className="hero__reply">{reply}</div>}
          </div>
        </div>
        <div className="world__dock">{dock}</div>
      </section>
    </div>
  );
}
