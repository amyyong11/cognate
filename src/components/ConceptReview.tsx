import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { Card as CardData, Concept, KeyPoint, Level, Topic } from '../../shared/types';
import { LEVELS } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import { buildDeck, buildIdeaCards, deckSize } from '../learning/hand';
import { CardBack, CardFront } from './Card';
import { PencilIcon, PlusIcon, SearchIcon } from './icons';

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
  if (!job && topic.deck?.length) {
    // Written in advance (the sample notes): nothing to wait for.
    decks.set(topic, (job = { cards: topic.deck, total: topic.deck.length, done: true, listeners: new Set() }));
  }
  if (!job) {
    const j: DeckJob = { cards: [], total: deckSize(topic), done: false, listeners: new Set() };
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
  level: Level;
  prompt: string;
  pipOpening: string;
  /** What a good explanation covers, one per line: the card's key points (what Rosy grades). */
  points: string;
}

const MAX_POINTS = 4;
/** The card writer takes at most 12 ideas per topic. */
const MAX_IDEAS = 12;
const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const toDraft = (c: CardData): Draft => ({
  level: c.level,
  prompt: c.prompt,
  pipOpening: c.pipOpening,
  points: c.keyPoints.map((k) => k.label).join('\n'),
});

/** Key points from the student's lines, keeping the hidden detail of any point left unchanged. */
function toKeyPoints(points: string, old: KeyPoint[] = []): KeyPoint[] {
  return lines(points)
    .slice(0, MAX_POINTS)
    .map((label, i) => {
      const same = old.find((k) => k.label === label);
      return { id: `kp${i + 1}`, label, detail: same?.detail ?? label };
    });
}

let added = 0;
const newCardId = () => `mine-${Date.now().toString(36)}-${added++}`;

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
  mode = 'new',
  onTitleChange,
}: {
  draft: Topic;
  sourceLabel: string;
  onBack: () => void;
  onStart: (topic: Topic) => void;
  /** 'edit': the cards of a topic already being taught (the nav bar's Cards list), saved in place. */
  mode?: 'new' | 'edit';
  /** Called as the student edits the deck name, so the nav bar can show it. */
  onTitleChange?: (title: string) => void;
}) {
  const [title, setTitle] = useState(topic.title);
  /** The AI's ideas plus any the student added. */
  const [allConcepts, setAllConcepts] = useState<Concept[]>(topic.concepts);
  const [conceptIds, setConceptIds] = useState(() => topic.concepts.map((c) => c.id));
  /** Ideas the student added whose cards are still being written. */
  const [writingIdeas, setWritingIdeas] = useState<Set<string>>(() => new Set());
  const [newIdea, setNewIdea] = useState<{ name: string; summary: string } | null>(null);
  const addedIdeasRef = useRef(new Set<string>());
  const [cards, setCards] = useState<CardData[]>(() => deckFor(topic).cards);
  const [ready, setReady] = useState(() => deckFor(topic).done);
  const deck = ready ? cards : null;
  const total = deckSize(topic);
  const [editing, setEditing] = useState<{ card: CardData; draft: Draft; isNew?: boolean } | null>(null);
  const [edited, setEdited] = useState<Set<string>>(() => new Set());
  /** Cards the student deleted, so a late batch doesn't bring them back. */
  const deletedRef = useRef(new Set<string>());

  useEffect(() => {
    const job = deckFor(topic);
    const listen = (c: CardData[], done: boolean) => {
      // Keep any card the student already edited while the rest were being written.
      // Keep the student's own cards and deletions too.
      setCards((prev) => [
        ...c.filter((x) => !deletedRef.current.has(x.id)).map((x) => prev.find((p) => p.id === x.id) ?? x),
        ...prev.filter((p) => p.source === 'student' || addedIdeasRef.current.has(p.conceptId)),
      ]);
      setReady(done);
    };
    listen(job.cards, job.done);
    job.listeners.add(listen);
    return () => {
      job.listeners.delete(listen);
    };
  }, [topic]);

  const concepts = allConcepts.filter((c) => conceptIds.includes(c.id));
  /** Search: an idea whose name or summary matches shows all its cards; otherwise only matching cards show. */
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const ideaHit = (c: Concept) => !q || c.name.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q);
  const cardHit = (d: CardData) => !q || d.prompt.toLowerCase().includes(q) || d.pipOpening.toLowerCase().includes(q);
  const visible = (c: Concept) => ideaHit(c) || cards.some((d) => d.conceptId === c.id && cardHit(d));
  const busy = !ready || writingIdeas.size > 0;

  function addIdea(e: FormEvent) {
    e.preventDefault();
    if (!newIdea?.name.trim() || !newIdea.summary.trim()) return;
    const name = newIdea.name.trim();
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'idea';
    let id = base;
    for (let n = 2; allConcepts.some((c) => c.id === id); n++) id = `${base}-${n}`;
    const last = concepts[concepts.length - 1];
    const concept: Concept = {
      id,
      name,
      summary: newIdea.summary.trim(),
      prerequisites: last ? [last.id] : [],
      misconceptions: [],
    };
    const nextConcepts = [...allConcepts, concept];
    addedIdeasRef.current.add(id);
    setAllConcepts(nextConcepts);
    setConceptIds((ids) => [...ids, id]);
    setNewIdea(null);
    setWritingIdeas((w) => new Set(w).add(id));
    // Rosy writes its four cards like the others (templates if the AI can't).
    buildIdeaCards({ ...topic, concepts: nextConcepts }, id).then((made) => {
      setCards((cs) => [...cs, ...made]);
      setWritingIdeas((w) => {
        const n = new Set(w);
        n.delete(id);
        return n;
      });
    });
  }
  const keptCards = cards.filter((c) => conceptIds.includes(c.conceptId));
  const cardCount = ready ? keptCards.length : concepts.length * LEVELS.length;

  function removeIdea(id: string) {
    setConceptIds((ids) => ids.filter((x) => x !== id));
  }

  function addCard(conceptId: string) {
    const card: CardData = {
      id: newCardId(),
      conceptId,
      level: 'recall',
      kind: 'learn',
      prompt: '',
      goal: '',
      anchor: '',
      keyPoints: [],
      pipOpening: '',
      source: 'student',
      reason: 'You added this card',
    };
    setEditing({ card, draft: toDraft(card), isNew: true });
  }

  function save(card: CardData, d: Draft, isNew?: boolean) {
    const prompt = d.prompt.trim();
    const pipOpening = d.pipOpening.trim() || prompt;
    const keyPoints = toKeyPoints(d.points, card.keyPoints);
    const pointsChanged = keyPoints.map((k) => k.label).join('|') !== card.keyPoints.map((k) => k.label).join('|');
    const next: CardData = {
      ...card,
      level: d.level,
      prompt,
      pipOpening,
      keyPoints,
      // A hand-written card's scenario is Rosy's opening; its goal is to cover the points.
      anchor: card.anchor || pipOpening,
      goal: !card.goal || pointsChanged ? `Explain: ${keyPoints.map((k) => k.label).join('; ')}.` : card.goal,
    };
    if (isNew) setCards((cs) => [...cs, next]);
    else {
      setCards((cs) => cs.map((c) => (c.id === card.id ? next : c)));
      setEdited((s) => new Set(s).add(card.id));
    }
    setEditing(null);
  }

  function remove(card: CardData) {
    deletedRef.current.add(card.id);
    setCards((cs) => cs.filter((c) => c.id !== card.id));
    setEditing(null);
  }

  function start() {
    if (!deck || busy) return;
    const keep = new Set(conceptIds);
    onStart({
      ...topic,
      title: title.trim() || topic.title,
      concepts: concepts.map((c) => ({ ...c, prerequisites: c.prerequisites.filter((p) => keep.has(p)) })),
      deck: deck.filter((c) => keep.has(c.conceptId)),
      createdAt: mode === 'edit' ? topic.createdAt : Date.now(),
    });
  }

  return (
    <section className="panel picker__panel review" aria-labelledby="review-title" aria-busy={!deck}>
      <h1 id="review-title" className="picker__title">
        {!deck ? 'Making your cards…' : mode === 'edit' ? 'Your cards' : 'Your cards are ready'}
      </h1>
      <p className="review__lead">
        {cardCount} cards from <strong>{sourceLabel}</strong> across {concepts.length}{' '}
        {concepts.length === 1 ? 'idea' : 'ideas'}.{' '}
        {ready ? 'Tap any card to change it, or add your own.' : 'This can take up to a minute.'}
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
        <label className="review__name-label" htmlFor="review-topic">
          Deck name
        </label>
        <span className="review__name-edit">
          <input
            id="review-topic"
            className="review__name-input"
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              onTitleChange?.(e.target.value.trim() || topic.title);
            }}
          />
          <PencilIcon className="review__name-pencil" />
        </span>
      </div>

      <div className="review__search">
        <SearchIcon className="review__search-icon" />
        <input
          id="review-search"
          className="field review__search-input"
          type="search"
          placeholder="Search ideas and cards"
          aria-label="Search ideas and cards"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {q && !concepts.some(visible) && <p className="review__no-match">No ideas or cards match “{query.trim()}”.</p>}

      <ol className="deck">
        {concepts.map((c, i) => (
          <li key={c.id} className="deck__idea" hidden={!visible(c)}>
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
              <div className="deck__tools">
                <button
                  type="button"
                  className="btn btn--cream deck__add"
                  aria-label={`Add a card for ${c.name}`}
                  onClick={() => addCard(c.id)}
                >
                  <PlusIcon size={13} /> Add a card
                </button>
                <button
                  type="button"
                  className="link-btn idea__remove"
                  disabled={conceptIds.length <= 1}
                  aria-label={`Remove ${c.name} and its cards`}
                  onClick={() => removeIdea(c.id)}
                >
                  Remove idea
                </button>
              </div>
            </div>
            <div className="deck__row">
              {LEVELS.flatMap((level, j) => {
                const here = cards.filter((d) => d.conceptId === c.id && d.level === level && (ideaHit(c) || cardHit(d)));
                if (!here.length) {
                  return (ready && !writingIdeas.has(c.id)) || q
                    ? []
                    : [
                        <div
                          key={level}
                          className={`deck-card deck-card--${level} is-waiting`}
                          role="status"
                          aria-label={`Writing the ${LEVEL_META[level].name} card for ${c.name}`}
                        >
                          <CardBack />
                          <span className="deck-card__level" aria-hidden="true">
                            {LEVEL_META[level].name}
                          </span>
                          <span className="deck-card__loading" aria-hidden="true">
                            <span className="spinner" />
                            Writing…
                          </span>
                        </div>,
                      ];
                }
                return here.map((card, k) => (
                  <button
                    key={card.id}
                    type="button"
                    className="deck-card"
                    style={{ '--deal-delay': `${(j + k) * 60}ms` } as CSSProperties}
                    aria-label={`Edit the ${LEVEL_META[level].name} card for ${c.name}: ${card.prompt}`}
                    onClick={() => setEditing({ card, draft: toDraft(card) })}
                  >
                    <CardFront card={card} idea={c.name} />
                    {card.source === 'student' ? (
                      <span className="deck-card__edited">Yours</span>
                    ) : (
                      edited.has(card.id) && <span className="deck-card__edited">Edited</span>
                    )}
                    <span className="deck-card__hint" aria-hidden="true">
                      Edit
                    </span>
                  </button>
                ));
              })}
            </div>
          </li>
        ))}
      </ol>

      {newIdea ? (
        <form className="deck__new-idea" onSubmit={addIdea}>
          <h2 className="idea__name">Add an idea</h2>
          <label className="idea__label" htmlFor="new-idea-name">
            Idea
          </label>
          <input
            id="new-idea-name"
            className="field"
            autoFocus
            maxLength={80}
            placeholder="e.g. Limiting factors"
            value={newIdea.name}
            onChange={(e) => setNewIdea({ ...newIdea, name: e.target.value })}
          />
          <label className="idea__label" htmlFor="new-idea-summary">
            What it means <span className="muted">(two or three accurate sentences; explanations are checked against this)</span>
          </label>
          <textarea
            id="new-idea-summary"
            className="field idea__area"
            rows={3}
            maxLength={800}
            placeholder="e.g. The rate of photosynthesis is held back by whichever input is in shortest supply: light, carbon dioxide or warmth."
            value={newIdea.summary}
            onChange={(e) => setNewIdea({ ...newIdea, summary: e.target.value })}
          />
          <div className="idea__actions">
            <button type="button" className="link-btn" onClick={() => setNewIdea(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={!newIdea.name.trim() || !newIdea.summary.trim()}>
              Add idea and make its cards
            </button>
          </div>
        </form>
      ) : (
        concepts.length < MAX_IDEAS && (
          <button type="button" className="btn btn--cream deck__add-idea" onClick={() => setNewIdea({ name: '', summary: '' })}>
            <PlusIcon size={16} /> Add an idea
          </button>
        )
      )}

      <div className="picker__actions">
        <button type="button" className="btn btn--cream" onClick={onBack}>
          {mode === 'edit' ? 'Back to Rosy' : 'Back to my notes'}
        </button>
        <button type="button" className="btn btn--primary btn--big" disabled={!deck || busy} onClick={start}>
          {mode === 'edit' ? 'Save changes' : 'Start teaching Rosy'}
        </button>
      </div>

      {editing && (
        <CardEditor
          card={editing.card}
          draft={editing.draft}
          ideaName={allConcepts.find((c) => c.id === editing.card.conceptId)?.name ?? ''}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onCancel={() => setEditing(null)}
          isNew={editing.isNew}
          onSave={() => save(editing.card, editing.draft, editing.isNew)}
          onDelete={editing.isNew ? undefined : () => remove(editing.card)}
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
  isNew,
  onChange,
  onCancel,
  onSave,
  onDelete,
}: {
  card: CardData;
  draft: Draft;
  ideaName: string;
  isNew?: boolean;
  onChange: (d: Draft) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
}) {
  const firstRef = useRef<HTMLTextAreaElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const pointCount = lines(draft.points).length;
  const ok = !!draft.prompt.trim() && pointCount >= 1 && pointCount <= MAX_POINTS;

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
          <CardFront card={{ ...card, level: draft.level, prompt: draft.prompt || 'Your question…' }} idea={ideaName} />
        </div>
        <div className="card-editor__fields">
          <h2 id="card-editor-title" className="card-editor__title">
            {isNew ? `New card: ${ideaName}` : `${LEVEL_META[card.level].name} card: ${ideaName}`}
          </h2>
          {isNew ? (
            <fieldset className="levels card-editor__levels">
              <legend className="idea__label">Level</legend>
              {LEVELS.map((l) => (
                <label key={l} className={'level-opt' + (draft.level === l ? ' is-active' : '')} title={LEVEL_META[l].blurb}>
                  <input type="radio" name="ce-level" checked={draft.level === l} onChange={() => onChange({ ...draft, level: l })} />
                  {LEVEL_META[l].name}
                </label>
              ))}
            </fieldset>
          ) : null}
          <p className="muted">{LEVEL_META[draft.level].blurb}</p>
          <label className="idea__label" htmlFor="ce-prompt">
            On the card <span className="muted">(the question you'll teach)</span>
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
            Rosy's first question {isNew && <span className="muted">(optional)</span>}
          </label>
          <textarea
            id="ce-opening"
            className="field idea__area"
            rows={isNew ? 2 : 3}
            maxLength={400}
            placeholder={isNew ? 'e.g. "My friend says plants eat soil. Is that true?"' : undefined}
            value={draft.pipOpening}
            onChange={(e) => onChange({ ...draft, pipOpening: e.target.value })}
          />
          <label className="idea__label" htmlFor="ce-points">
            A good explanation covers… <span className="muted">(one per line, up to {MAX_POINTS}; Rosy checks for these)</span>
          </label>
          <textarea
            id="ce-points"
            className="field idea__area"
            rows={3}
            placeholder={'e.g. Plants make their own food\nThey use light, water and carbon dioxide'}
            value={draft.points}
            onChange={(e) => onChange({ ...draft, points: e.target.value })}
          />
          {pointCount > MAX_POINTS && <p className="picker__note is-warn">Keep it to {MAX_POINTS} points.</p>}
          <div className="idea__actions">
            {onDelete && (
              <button type="button" className="link-btn idea__remove card-editor__delete" onClick={onDelete}>
                Delete card
              </button>
            )}
            <button type="button" className="link-btn" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={!ok}>
              {isNew ? 'Add card' : 'Save card'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
