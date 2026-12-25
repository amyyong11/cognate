import type { CSSProperties, ReactNode } from 'react';
import type { GrowthStage } from '../../shared/types';
import { STAGE_NAMES } from '../learning/config';
import { StageIcon } from './icons';
import { Meadow3D } from './Meadow3D';

/** The meadow behind Rosy: a 3D outdoor scene (see src/scene/meadow.ts). */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <Meadow3D />
    </div>
  );
}

/** A soft contact shadow under Rosy, so she sits on the 3D grass. */
function GroundShadow() {
  return <span className="hero__shadow" aria-hidden="true" />;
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
}: {
  /** The evolution meter, top-right of the meadow. */
  meter: ReactNode;
  pip: ReactNode;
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
          <div className="hero">
            <span className="hero__halo" aria-hidden="true" />
            <GroundShadow />
            {pip}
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
