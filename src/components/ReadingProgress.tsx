import { useEffect, useState } from 'react';
import { PageIcon } from './icons';

/**
 * What's happening, by seconds waited. A guide: the server doesn't report its steps, so the
 * last one stays up (with a word of reassurance for long files) until the reading is done.
 */
const STEPS: { from: number; file: string; notes: string }[] = [
  { from: 0, file: 'Opening your file…', notes: 'Getting your notes…' },
  { from: 3, file: 'Reading through your file…', notes: 'Reading through your notes…' },
  { from: 10, file: 'Picking out the key ideas…', notes: 'Picking out the key ideas…' },
  { from: 75, file: 'Still reading. Big files can take a few minutes…', notes: 'Still reading. Long notes take a little longer…' },
];

/** Seconds for the bar to cover about two thirds of the way. ~30 s reaches 85%. */
const BAR_PACE = 16;
/** The bar never passes this until the reading is really done. */
const BAR_CAP = 96;

/**
 * Shown while the AI reads the student's notes: a progress bar and what's happening right now.
 * The bar is an estimate on a slowing curve (the server sends no real progress), so it never
 * looks finished before the cards are ready.
 * The app reads the notes, not Rosy: she only ever learns from what the student teaches her.
 */
export function ReadingProgress({ name, isFile, onCancel }: { name: string; isFile: boolean; onCancel: () => void }) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setMs(Date.now() - start), 250);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.floor(ms / 1000);
  const percent = Math.round(BAR_CAP * (1 - Math.exp(-ms / 1000 / BAR_PACE)));

  const step = [...STEPS].reverse().find((s) => elapsed >= s.from)!;

  return (
    <section className="panel picker__panel reading" aria-busy="true" aria-labelledby="reading-title">
      <h1 id="reading-title" className="picker__title">
        Making your cards
      </h1>
      {isFile && (
        <div className="reading__file">
          <span className="attachment__icon" aria-hidden="true">
            <PageIcon size={18} />
          </span>
          <span className="attachment__name" title={name}>
            {name}
          </span>
        </div>
      )}

      <div
        className="deck-progress__bar reading__bar"
        role="progressbar"
        aria-label="Making your cards"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="reading__status" role="status" key={step.from}>
        {isFile ? step.file : step.notes}
      </p>
      {elapsed < STEPS[STEPS.length - 1].from && <p className="reading__hint">This can take about 30 seconds.</p>}

      <div className="reading__actions">
        <button type="button" className="link-btn reading__cancel" onClick={onCancel}>
          Cancel and go back
        </button>
      </div>
    </section>
  );
}
