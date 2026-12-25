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

/**
 * Shown while the AI reads the student's notes: a spinner and what's happening right now.
 * The app reads the notes, not Rosy: she only ever learns from what the student teaches her.
 */
export function ReadingProgress({ name, isFile, onCancel }: { name: string; isFile: boolean; onCancel: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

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

      <div className="reading__spinner" aria-hidden="true" />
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
