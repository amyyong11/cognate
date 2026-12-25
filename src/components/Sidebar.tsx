import { LEVELS, type Concept, type Level } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import { ClockIcon } from './icons';
import { dueLabel, type ReviewItem } from '../learning/memory';

export interface ConceptRowData {
  concept: Concept;
  level: Level; // current frontier level
  /** Fill 0..1 for each of the 4 level segments. */
  fill: [number, number, number, number];
  dueForReview: boolean;
}

export function Sidebar({ rows, reviews, now }: { rows: ConceptRowData[]; reviews: ReviewItem[]; now: number }) {
  return (
    <aside className="panel sidebar" aria-labelledby="sidebar-title">
      <h2 id="sidebar-title" className="sidebar__title">What Rosy understands</h2>

      <ul className="sidebar__list">
        {rows.map(({ concept, level, fill, dueForReview }) => (
          <li key={concept.id} className="concept-row">
            <div className="concept-row__top">
              <span className="concept-row__name">{concept.name}</span>
              <span className="concept-row__level" style={{ color: LEVEL_META[level].color }}>
                {LEVEL_META[level].name}
              </span>
            </div>
            <div
              className="depth-bar"
              role="img"
              aria-label={`${concept.name}: working on ${LEVEL_META[level].name}`}
            >
              {LEVELS.map((lvl, i) => (
                <span key={lvl} className="depth-bar__seg">
                  <span
                    className="depth-bar__fill"
                    style={{ width: `${Math.round(fill[i] * 100)}%`, background: LEVEL_META[lvl].color }}
                  />
                </span>
              ))}
            </div>
            {dueForReview && (
              <div className="concept-row__due">
                <ClockIcon /> Review soon
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="legend" aria-label="Depth levels">
        {LEVELS.map((lvl) => (
          <span key={lvl} className="legend__item">
            <span className="legend__swatch" style={{ background: LEVEL_META[lvl].color }} />
            {LEVEL_META[lvl].name}
          </span>
        ))}
      </div>

      <section className="review-box" aria-labelledby="review-title">
        <h3 id="review-title" className="review-box__title">
          <ClockIcon size={18} className="review-box__clock" /> Coming back for review
        </h3>
        {reviews.length ? (
          <ul className="review-box__list">
            {reviews.slice(0, 4).map((r) => (
              <li key={r.conceptId} className={'review-box__item' + (r.due ? ' is-due' : '')}>
                <span className="review-box__name">{r.name}</span>
                <span className="review-box__when">{dueLabel(r.dueAt, now)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="review-box__empty">
            Ideas you teach Rosy well come back here before she forgets them, so they stick.
          </p>
        )}
      </section>
    </aside>
  );
}
