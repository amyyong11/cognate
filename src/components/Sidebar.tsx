import type { CardOutcome, Topic, TopicProgress } from '../../shared/types';
import { applyOutcome } from '../learning/levels';
import { learned, mixUps } from '../learning/understanding';

/**
 * `live`: the card being taught right now, as if it ended this moment. The panel shows Rosy's
 * understanding with it included, so it changes as the student explains (nothing is saved until
 * the card ends).
 */
export function Sidebar({ topic, progress, now, live = null }: { topic: Topic; progress: TopicProgress; now: number; live?: CardOutcome | null }) {
  const shown = live ? applyOutcome(progress, topic, { ...live, at: now }) : progress;
  const mixed = mixUps(topic, shown);

  return (
    <aside className="panel sidebar" aria-labelledby="sidebar-title">
      <h2 id="sidebar-title" className="sidebar__title">What Rosy understands</h2>

      {mixed.length > 0 && (
        <section className="mixups" aria-labelledby="mixups-title">
          <h3 id="mixups-title" className="mixups__title">
            Rosy's mix-ups <span className="mixups__count">{mixed.length}</span>
          </h3>
          <ul className="mixups__list">
            {mixed.map((m) => (
              <li key={m.conceptId} className="mixups__item">
                <span className="mixups__belief">“I think {m.belief}.”</span>
                <span className="mixups__idea">{m.conceptName}</span>
              </li>
            ))}
          </ul>
          <p className="mixups__hint">Explain it again and she'll fix it.</p>
        </section>
      )}

      <ul className="sidebar__list">
        {topic.concepts.map((c) => {
          const pct = Math.round(learned(shown.memory[c.id]) * 100);
          const teaching = live?.conceptId === c.id;
          return (
            <li key={c.id} className={'u-row' + (teaching ? ' is-live' : '')}>
              <div className="u-row__top">
                <span className="u-row__name">{c.name}</span>
                {teaching && <span className="u-row__now">Teaching now</span>}
              </div>
              <div
                className="u-bar"
                role="progressbar"
                aria-label={`How much Rosy has learned about ${c.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
              >
                <span className="u-bar__fill" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
