import type { ReactNode } from 'react';
import type { GrowthStage } from '../../shared/types';
import { STAGE_NAMES } from '../learning/config';

export function Hills() {
  return (
    <svg className="hills" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 90 C150 40 300 40 460 85 S780 140 1000 70 V200 H0 Z" fill="var(--hill-1)" />
      <path d="M0 150 C180 100 360 120 520 145 S820 175 1000 125 V200 H0 Z" fill="var(--hill-2)" />
      {/* a few grass tufts */}
      {[80, 230, 610, 870].map((x) => (
        <path key={x} d={`M${x} 158 l4 -12 l3 12 l4 -9 l2 9`} stroke="#5fc495" strokeWidth="3" fill="none" strokeLinecap="round" />
      ))}
    </svg>
  );
}

export function StagePill({ stage }: { stage: GrowthStage }) {
  return (
    <ol className="stage-pill" aria-label={`Growth stage: ${STAGE_NAMES[stage - 1]}`}>
      {STAGE_NAMES.map((name, i) => (
        <li key={name} className={i + 1 === stage ? 'is-current' : i + 1 < stage ? 'is-past' : ''}>
          {name}
        </li>
      ))}
    </ol>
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

/** The grassy hill panel. `pip` goes on the left, `side` (speech box or chat) on the right. */
export function Scene({
  stage,
  pip,
  side,
  banner,
  chat = false,
}: {
  stage: GrowthStage;
  pip: ReactNode;
  side: ReactNode;
  banner?: string | null;
  chat?: boolean;
}) {
  return (
    <section className={'scene panel' + (chat ? ' scene--chat' : '')} aria-label="Rosy's meadow">
      <Hills />
      <StagePill stage={stage} />
      {banner && (
        <div className="evolve-banner" role="status">
          {banner}
        </div>
      )}
      <div className="scene__pip">
        {pip}
        <span className="scene__nametag">Rosy</span>
      </div>
      <div className="scene__side">{side}</div>
    </section>
  );
}
