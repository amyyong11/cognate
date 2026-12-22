import { useLayoutEffect, useRef, useState } from 'react';
import type { GrowthStage } from '../../shared/types';
import { MAX_STAGE, STAGE_NAMES } from '../learning/config';

interface Props {
  stage: GrowthStage;
  playing: boolean;
  busy: boolean; // an evolve animation is running
  onJump: (stage: GrowthStage) => void;
  onPlay: () => void;
  onPause: () => void;
  onExit: () => void;
}

/** Bottom panel shown in growth-preview (test) mode: step or play through Rosy's stages. */
export function GrowthPreview({ stage, playing, busy, onJump, onPlay, onPause, onExit }: Props) {
  const atEnd = stage >= MAX_STAGE;
  const listRef = useRef<HTMLOListElement>(null);
  const [track, setTrack] = useState({ left: 0, width: 0, fill: 0 });

  // The track runs from the first step's centre to the last; the fill glides to the current one.
  useLayoutEffect(() => {
    const measure = () => {
      const items = listRef.current?.querySelectorAll<HTMLElement>('.growth-step');
      if (!items?.length) return;
      const mid = (el: HTMLElement) => el.offsetLeft + el.offsetWidth / 2;
      const first = mid(items[0]);
      setTrack({ left: first, width: mid(items[items.length - 1]) - first, fill: mid(items[stage - 1]) - first });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [stage]);

  return (
    <section className="panel bottom-panel growth-preview" aria-labelledby="growth-heading">
      <h2 id="growth-heading" className="card-area__heading">
        Growth preview
      </h2>
      <p className="growth-preview__note">Just a preview. Rosy's real progress isn't changed.</p>

      <ol className="growth-preview__stages" ref={listRef}>
        <span className="growth-track" style={{ left: track.left, width: track.width }} aria-hidden="true">
          <span className="growth-track__fill" style={{ width: track.fill }} />
        </span>
        {STAGE_NAMES.map((name, i) => {
          const s = (i + 1) as GrowthStage;
          return (
            <li key={name}>
              <button
                className={'growth-step' + (s === stage ? ' is-current' : s < stage ? ' is-past' : '')}
                aria-current={s === stage ? 'step' : undefined}
                disabled={busy || playing || s === stage}
                onClick={() => onJump(s)}
              >
                <span className="growth-step__num">{s}</span>
                {name}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="growth-preview__actions">
        <button
          className="btn btn--primary growth-preview__play"
          onClick={playing ? onPause : onPlay}
          disabled={busy && !playing}
        >
          {playing ? 'Pause' : atEnd ? 'Replay from Egg' : 'Play all'}
        </button>
        <button className="btn btn--cream" disabled={busy || playing || atEnd} onClick={() => onJump((stage + 1) as GrowthStage)}>
          Next stage
        </button>
        <button className="btn btn--cream" onClick={onExit}>
          Exit preview
        </button>
      </div>
    </section>
  );
}
