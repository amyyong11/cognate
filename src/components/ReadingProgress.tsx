import { useEffect, useState } from 'react';
import { CheckIcon, PageIcon } from './icons';

/** When "Reading" hands over to "Finding the key ideas" (a guide; the server doesn't report steps). */
const FIND_AFTER_S = 8;
/** After this long, reassure the student that long notes are slow. */
const SLOW_AFTER_S = 40;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Shown while the AI reads the student's notes: the steps, a moving bar and a timer,
 * so it's clear something is happening. Card writing is the next screen's step.
 */
export function ReadingProgress({ name, isFile, onCancel }: { name: string; isFile: boolean; onCancel: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const active = elapsed < FIND_AFTER_S ? 1 : 2;
  const steps = [
    isFile ? `Opened ${name}` : 'Got your notes',
    isFile ? 'Reading your file' : 'Reading your notes',
    'Finding the key ideas',
    'Writing your cards',
  ];

  return (
    <section className="panel picker__panel reading" aria-busy="true" aria-labelledby="reading-title">
      <h1 id="reading-title" className="picker__title">
        Rosy is reading…
      </h1>
      <div className="reading__file">
        <span className="attachment__icon" aria-hidden="true">
          <PageIcon size={22} />
        </span>
        <span className="attachment__name">{name}</span>
      </div>

      <div className="reading__bar" role="progressbar" aria-label="Reading your notes" aria-valuetext={steps[active]}>
        <span />
      </div>

      <ol className="reading__steps" aria-live="polite">
        {steps.map((label, i) => {
          const state = i < active ? 'is-done' : i === active ? 'is-active' : '';
          return (
            <li key={label} className={'reading__step ' + state}>
              <span className="reading__dot" aria-hidden="true">
                {i < active ? <CheckIcon size={12} /> : i === active ? <i /> : null}
              </span>
              <span>
                {label}
                {i === active && '…'}
                {i < active && <span className="visually-hidden"> (done)</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="reading__time">
        <span aria-hidden="true">{mmss(elapsed)}</span>
        {elapsed >= SLOW_AFTER_S && <> · Long notes can take a minute or two. Hang tight!</>}
      </p>

      <div className="picker__actions reading__actions">
        <button type="button" className="btn btn--cream" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
