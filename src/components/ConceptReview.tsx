import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { Card as CardData, Topic } from '../../shared/types';
import { LEVELS } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import { buildDeck } from '../learning/hand';
import { CardBack, CardFront } from './Card';

/**
 * One deck per draft topic, so a remount (or React's dev double-run) doesn't pay for it
 * twice. Cards arrive an idea at a time; listeners get the cards so far.
 */
interface DeckJob {
  cards: CardData[];
  total: number;
  done: boolean;
  listeners: Set<(cards: CardData[], done: boolean) => void>;
}
const decks = new WeakMap<Topic, DeckJob>();
function deckFor(topic: Topic): DeckJob {
  let job = decks.get(topic);
  if (!job) {
    const j: DeckJob = { cards: [], total: topic.concepts.length * LEVELS.length, done: false, listeners: new Set() };
    const tell = () => j.listeners.forEach((l) => l(j.cards, j.done));
    buildDeck(topic, (batch) => {
      j.cards = [...j.cards, ...batch];
      tell();
    }).then((all) => {
      j.cards = all;
      j.done = true;
      tell();
    });
    decks.set(topic, (job = j));
  }
  return job;
}

interface Draft {
  prompt: string;
  pipOpening: string;
  goal: string;
}

/**
 * After the AI reads the student's notes or file: every card made from them, as the
 * real cards (each idea at each level), so the student can check and edit any of them
 * before teaching starts. The checked cards are dealt first.
 */
export function ConceptReview({
  draft: topic,
  sourceLabel,
  onBack,
  onStart,
}: {
  draft: Topic;
  sourceLabel: string;
  onBack: () => void;
  onStart: (topic: Topic) => void;
}) {
  const [title, setTitle] = useState(topic.title);
  const [conceptIds, setConceptIds] = useState(() => topic.concepts.map((c) => c.id));
  const [cards, setCards] = useState<CardData[]>(() => deckFor(topic).cards);
  const [ready, setReady] = useState(() => deckFor(topic).done);
  const deck = ready ? cards : null;
  const total = topic.concepts.length * LEVELS.length;
  const [editing, setEditing] = useState<{ card: CardData; draft: Draft } | null>(null);
  const [edited, setEdited] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const job = deckFor(topic);
    const listen = (c: CardData[], done: boolean) => {
      // Keep any card the student already edited while the rest were being written.
      setCards((prev) => c.map((x) => prev.find((p) => p.id === x.id) ?? x));
      setReady(done);
    };
    listen(job.cards, job.done);
    job.listeners.add(listen);
    return () => {
      job.listeners.delete(listen);
    };
  }, [topic]);

  const concepts = topic.concepts.filter((c) => conceptIds.includes(c.id));
  const cardCount = concepts.length * LEVELS.length;

  function removeIdea(id: string) {
    setConceptIds((ids) => ids.filter((x) => x !== id));
  }

  function save(card: CardData, d: Draft) {
    setCards((cs) =>
      cs.map((c) =>
        c.id === card.id ? { ...c, prompt: d.prompt.trim(), pipOpening: d.pipOpening.trim(), goal: d.goal.trim() } : c,
      ),
    );
    setEdited((s) => new Set(s).add(card.id));
    setEditing(null);
  }

  function start() {
    if (!deck) return;
    const keep = new Set(conceptIds);
    onStart({
      ...topic,
      title: title.trim() || topic.title,
      concepts: concepts.map((c) => ({ ...c, prerequisites: c.prerequisites.filter((p) => keep.has(p)) })),
      deck: deck.filter((c) => keep.has(c.conceptId)),
      createdAt: Date.now(),
    });
  }

  return (
    <section className="panel picker__panel review" aria-labelledby="review-title" aria-busy={!deck}>
      <h1 id="review-title" className="picker__title">
        {deck ? 'Your cards are ready' : 'Rosy is making your cards…'}
      </h1>
      <p className="review__lead">
        {cardCount} cards from <strong>{sourceLabel}</strong>: {concepts.length} {concepts.length === 1 ? 'idea' : 'ideas'},
        each at four levels. {deck ? 'Tap any card to change it.' : 'This can take up to a minute.'}
      </p>

      {!deck && (
        <div className="deck-progress" aria-live="polite">
          <div
            className="deck-progress__bar"
            role="progressbar"
            aria-label="Writing your cards"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={cards.length}
          >
            <span style={{ width: `${Math.max(4, (cards.length / total) * 100)}%` }} />
          </div>
          <span>
            {cards.length} of {total} cards written
          </span>
        </div>
      )}

      <div className="review__name">
        <label className="picker__label" htmlFor="review-topic">
          Topic name
        </label>
        <input
          id="review-topic"
          className="field"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <ol className="deck">
        {concepts.map((c, i) => (
          <li key={c.id} className="deck__idea">
            <div className="deck__head">
              <span className="idea__num" aria-hidden="true">
                {i + 1}
              </span>
              <div className="deck__title">
                <h2 className="idea__name">{c.name}</h2>
                <p className="deck__summary" title={c.summary}>
                  {c.summary}
                </p>
                {c.sourceNote && (
                  <p className="idea__meta">
                    <span className="idea__tag idea__tag--warn">Heads up</span> {c.sourceNote}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="link-btn idea__remove"
                disabled={conceptIds.length <= 1}
                aria-label={`Remove ${c.name} and its cards`}
                onClick={() => removeIdea(c.id)}
              >
                Remove
              </button>
            </div>
            <div className="deck__row">
              {LEVELS.map((level, j) => {
                const card = cards.find((d) => d.conceptId === c.id && d.level === level);
                return card ? (
                  <button
                    key={level}
                    type="button"
                    className="deck-card"
                    style={{ '--deal-delay': `${(i * 4 + j) * 40}ms` } as CSSProperties}
                    aria-label={`Edit the ${LEVEL_META[level].name} card for ${c.name}: ${card.prompt}`}
                    onClick={() => setEditing({ card, draft: { prompt: card.prompt, pipOpening: card.pipOpening, goal: card.goal } })}
                  >
                    <CardFront card={card} />
                    {edited.has(card.id) && <span className="deck-card__edited">Edited</span>}
                    <span className="deck-card__hint" aria-hidden="true">
                      Edit
                    </span>
                  </button>
                ) : (
                  <div key={level} className="deck-card is-waiting" aria-hidden="true">
                    <CardBack />
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ol>

      <div className="picker__actions">
        <button type="button" className="btn btn--cream" onClick={onBack}>
          Back to my notes
        </button>
        <button type="button" className="btn btn--primary btn--big" disabled={!deck} onClick={start}>
          Start teaching Rosy
        </button>
      </div>

      {editing && (
        <CardEditor
          card={editing.card}
          draft={editing.draft}
          ideaName={topic.concepts.find((c) => c.id === editing.card.conceptId)?.name ?? ''}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onCancel={() => setEditing(null)}
          onSave={() => save(editing.card, editing.draft)}
        />
      )}
    </section>
  );
}

/** Edit one card, with the card itself updating as you type. */
function CardEditor({
  card,
  draft,
  ideaName,
  onChange,
  onCancel,
  onSave,
}: {
  card: CardData;
  draft: Draft;
  ideaName: string;
  onChange: (d: Draft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const firstRef = useRef<HTMLTextAreaElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const ok = !!draft.prompt.trim() && !!draft.pipOpening.trim() && !!draft.goal.trim();

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelRef.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ok) onSave();
  };

  return (
    <div className="card-editor" role="dialog" aria-modal="true" aria-labelledby="card-editor-title" onClick={onCancel}>
      <form className="panel card-editor__panel" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        <div className="card-editor__preview">
          <CardFront card={{ ...card, prompt: draft.prompt || ' ' }} />
        </div>
        <div className="card-editor__fields">
          <h2 id="card-editor-title" className="card-editor__title">
            {LEVEL_META[card.level].name} card: {ideaName}
          </h2>
          <p className="muted">{LEVEL_META[card.level].blurb}</p>
          <label className="idea__label" htmlFor="ce-prompt">
            On the card
          </label>
          <textarea
            id="ce-prompt"
            ref={firstRef}
            className="field idea__area"
            rows={2}
            maxLength={200}
            value={draft.prompt}
            onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
          />
          <label className="idea__label" htmlFor="ce-opening">
            Rosy's first question
          </label>
          <textarea
            id="ce-opening"
            className="field idea__area"
            rows={3}
            maxLength={400}
            value={draft.pipOpening}
            onChange={(e) => onChange({ ...draft, pipOpening: e.target.value })}
          />
          <label className="idea__label" htmlFor="ce-goal">
            A good explanation… <span className="muted">(what you're marked on)</span>
          </label>
          <textarea
            id="ce-goal"
            className="field idea__area"
            rows={2}
            maxLength={400}
            value={draft.goal}
            onChange={(e) => onChange({ ...draft, goal: e.target.value })}
          />
          <div className="idea__actions">
            <button type="button" className="link-btn" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={!ok}>
              Save card
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
