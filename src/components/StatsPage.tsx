import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { LEVELS, type CardOutcome, type GrowthStage, type Topic, type TopicProgress } from '../../shared/types';
import { LEVEL_META, PASS_SCORE, STAGE_BLURBS, STAGE_NAMES } from '../learning/config';
import { newConceptMemory, nextStageGoal } from '../learning/levels';
import { dueLabel } from '../learning/memory';
import { toughestCards } from '../learning/practice';
import { Backdrop, EvolutionMeter, GroundShadow, HeroGrass } from './Scene';

/** Weeks of activity shown, newest on the right (like GitHub's contribution graph). */
const WEEKS = 26;
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local-midnight timestamp for the day containing `t`. */
const dayStart = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** Steps back one calendar day, safe across daylight-saving changes. */
const prevDay = (t: number) => dayStart(t - DAY / 2);
const nextDay = (t: number) => dayStart(t + DAY * 1.5);
const fmtDay = (t: number) => {
  const d = new Date(t);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
};
/** Activity bucket 0..4: none, 1, 2, 3–4, 5+ cards that day. */
const bucket = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);

interface DayCell {
  t: number;
  count: number;
  strong: number;
  future: boolean;
}

function useActivity(outcomes: CardOutcome[], now: number) {
  return useMemo(() => {
    const byDay = new Map<number, { count: number; strong: number }>();
    for (const o of outcomes) {
      const k = dayStart(o.at);
      const v = byDay.get(k) ?? { count: 0, strong: 0 };
      v.count++;
      if (o.depth_score >= PASS_SCORE) v.strong++;
      byDay.set(k, v);
    }
    // Columns are weeks (Sun..Sat); the last column holds today.
    const today = dayStart(now);
    let start = today;
    for (let i = 0; i < new Date(today).getDay() + (WEEKS - 1) * 7; i++) start = prevDay(start);
    const weeks: DayCell[][] = [];
    let t = start;
    for (let w = 0; w < WEEKS; w++) {
      const col: DayCell[] = [];
      for (let d = 0; d < 7; d++) {
        const v = byDay.get(t);
        col.push({ t, count: v?.count ?? 0, strong: v?.strong ?? 0, future: t > today });
        t = nextDay(t);
      }
      weeks.push(col);
    }
    // Streak: consecutive active days ending today (or yesterday, if today is still empty).
    let streak = 0;
    let s = byDay.has(today) ? today : prevDay(today);
    while (byDay.has(s)) {
      streak++;
      s = prevDay(s);
    }
    return { weeks, streak, activeDays: byDay.size };
  }, [outcomes, now]);
}

function StatTile({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-tile__value">{value}</span>
      <span className="stat-tile__label">{label}</span>
    </div>
  );
}

function ActivityGrid({ weeks }: { weeks: DayCell[][] }) {
  const [hover, setHover] = useState<{ cell: DayCell; x: number; y: number } | null>(null);
  const total = weeks.flat().reduce((n, c) => n + c.count, 0);
  // Month labels over the first column that starts in a new month.
  // A label needs about three columns of room, so a partial first month that would
  // collide with the next label is left blank.
  const monthOf = (i: number) => new Date(weeks[i][0].t).getMonth();
  const starts = weeks.map((_, i) => i === 0 || monthOf(i - 1) !== monthOf(i));
  const monthAt = weeks.map((_, i) =>
    starts[i] && !starts.slice(i + 1, i + 3).some(Boolean) ? MONTHS[monthOf(i)] : '',
  );
  const tip = (c: DayCell) =>
    c.count === 0 ? `No cards on ${fmtDay(c.t)}` : `${c.count} card${c.count === 1 ? '' : 's'} on ${fmtDay(c.t)} · ${c.strong} strong`;

  return (
    <div className="activity">
      <div className="activity__scroll" style={{ '--weeks': weeks.length } as CSSProperties} onMouseLeave={() => setHover(null)}>
        <div className="activity__grid" aria-hidden="true">
          <span />
          {monthAt.map((m, i) => (
            <span key={i} className="activity__month">
              {m}
            </span>
          ))}
          {WEEKDAYS.map((wd, d) => (
            <FragmentRow key={wd} label={d % 2 === 1 ? wd : ''}>
              {weeks.map((col) => {
                const c = col[d];
                return (
                  <span
                    key={c.t}
                    className={'activity__cell' + (c.future ? ' is-future' : '')}
                    data-level={bucket(c.count)}
                    onMouseEnter={(e) => {
                      if (c.future) return setHover(null);
                      const r = e.currentTarget.getBoundingClientRect();
                      const p = e.currentTarget.closest('.activity')!.getBoundingClientRect();
                      setHover({ cell: c, x: r.left - p.left + r.width / 2, y: r.top - p.top });
                    }}
                  />
                );
              })}
            </FragmentRow>
          ))}
        </div>
      </div>
      {hover && (
        <div className="activity__tip" style={{ left: hover.x, top: hover.y }} role="presentation">
          {tip(hover.cell)}
        </div>
      )}
      <div className="activity__foot">
        <span className="activity__total">
          {total} card{total === 1 ? '' : 's'} in the last {weeks.length} weeks
        </span>
        <span className="activity__legend" aria-hidden="true">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="activity__cell" data-level={l} />
          ))}
          More
        </span>
      </div>
      {/* The same data for screen readers: active days only. */}
      <table className="sr-only">
        <caption>Cards taught per day, last {weeks.length} weeks</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Cards</th>
            <th scope="col">Strong explanations</th>
          </tr>
        </thead>
        <tbody>
          {weeks.flat().filter((c) => c.count > 0).map((c) => (
            <tr key={c.t}>
              <td>{fmtDay(c.t)}</td>
              <td>{c.count}</td>
              <td>{c.strong}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One weekday row: its label, then a cell per week (grid children, no wrapper element). */
function FragmentRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="activity__day">{label}</span>
      {children}
    </>
  );
}

/**
 * Topic stats: Rosy at her current stage with what she needs to grow next, headline
 * numbers, how deep each idea goes, and a GitHub-style grid of daily teaching activity.
 */
export function StatsPage({ topic, progress, now, pip }: { topic: Topic; progress: TopicProgress; now: number; pip: ReactNode }) {
  const outcomes = useMemo(
    () => topic.concepts.flatMap((c) => progress.memory[c.id]?.history ?? []).sort((a, b) => a.at - b.at),
    [topic, progress],
  );
  const { weeks, streak, activeDays } = useActivity(outcomes, now);
  const stage: GrowthStage = progress.stage;
  const goal = nextStageGoal(stage, topic, progress);
  const strong = outcomes.filter((o) => o.depth_score >= PASS_SCORE).length;
  const tough = toughestCards(progress);
  const atLevel = LEVELS.map((lvl) => topic.concepts.filter((c) => (progress.memory[c.id] ?? newConceptMemory()).level === lvl).length);

  return (
    <div className="world stats">
      <Backdrop />
      <div className="stats__layout">
        <section className="panel stats__rosy" aria-labelledby="stats-stage">
          <div className="hero hero--stats">
            <GroundShadow />
            {pip}
            <HeroGrass />
            <span className="hero__nametag">Rosy</span>
          </div>
          <EvolutionMeter stage={stage} />
          <p className="stats__blurb">{STAGE_BLURBS[stage]}</p>
          <div className="stats__next" id="stats-stage">
            {goal ? (
              <>
                <span className="stats__next-label">Next: {goal.next}</span>
                <span className="stats__next-needs">Needs {goal.needs}</span>
              </>
            ) : (
              <span className="stats__next-label">Final form reached: {STAGE_NAMES[stage - 1]}</span>
            )}
          </div>
        </section>

        <div className="stats__main">
          <h1 className="stats__title">Teaching stats: {topic.title}</h1>
          <div className="stats__tiles">
            <StatTile value={outcomes.length} label="Cards taught" />
            <StatTile value={strong} label="Strong explanations" />
            <StatTile value={activeDays} label="Days active" />
            <StatTile value={`${streak} day${streak === 1 ? '' : 's'}`} label="Current streak" />
          </div>

          <section className="panel stats__panel" aria-labelledby="stats-activity">
            <h2 id="stats-activity" className="stats__h2">Teaching activity</h2>
            <ActivityGrid weeks={weeks} />
          </section>

          <section className="panel stats__panel" aria-labelledby="stats-depth">
            <h2 id="stats-depth" className="stats__h2">How deep Rosy understands</h2>
            <div className="depth-split" role="img" aria-label={LEVELS.map((l, i) => `${atLevel[i]} at ${LEVEL_META[l].name}`).join(', ')}>
              {LEVELS.map((l, i) =>
                atLevel[i] ? (
                  <span key={l} className="depth-split__seg" style={{ flexGrow: atLevel[i], background: LEVEL_META[l].color }} />
                ) : null,
              )}
            </div>
            <ul className="depth-split__legend">
              {LEVELS.map((l, i) => (
                <li key={l}>
                  <span className="legend__swatch" style={{ background: LEVEL_META[l].color }} />
                  <span className="depth-split__name">{LEVEL_META[l].name}</span>
                  <span className="depth-split__count">
                    {atLevel[i]} idea{atLevel[i] === 1 ? '' : 's'}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel stats__panel" aria-labelledby="stats-tough">
            <h2 id="stats-tough" className="stats__h2">Questions to practise</h2>
            {tough.length ? (
              <ul className="tough">
                {tough.slice(0, 6).map((r) => (
                  <li key={r.card.id} className="tough__item">
                    <span className="tough__prompt">{r.card.prompt}</span>
                    <span className="tough__meta">
                      {topic.concepts.find((c) => c.id === r.card.conceptId)?.name ?? ''} · {LEVEL_META[r.card.level].name} · tricky{' '}
                      {r.struggles} of {r.attempts} time{r.attempts === 1 ? '' : 's'}
                    </span>
                    <span className={'tough__when' + (r.dueAt! <= now ? ' is-due' : '')}>
                      {r.dueAt! <= now ? 'In your next hand' : `Back ${dueLabel(r.dueAt!, now)}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tough__empty">
                Questions you find tricky show up here, and come back in your hand until you've explained them well twice.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
