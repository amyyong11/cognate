import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import type { StudentLevel, Topic } from '../../shared/types';
import { ApiError, setupTopic } from '../api/client';
import { Pip, type PipHandle } from '../pip/Pip';
import { makeTopicId } from '../state/store';
import { PageIcon } from './icons';
import { ACCEPTED_FILES, extractText, FileReadError } from '../files/extractText';
import bundledAlgorithms from '../content/algorithms.json';

/**
 * For now the picker skips the topic API: "Start teaching Rosy" goes straight to the
 * cards. Algorithms uses its bundled content; anything else gets a simple placeholder
 * concept list (the cards fall back to templates). Set to false to use /api/topic again.
 */
const SKIP_TOPIC_API = true;

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'idea';

function localTopic(title: string, level: StudentLevel, sourceText?: string): Topic {
  const base = { id: makeTopicId(title), title, level, sourceText, createdAt: Date.now() };
  if (!sourceText && /^\s*algorithms?\s*$/i.test(title)) return { ...base, title: 'Algorithms', concepts: bundledAlgorithms.concepts };
  const names = [`What ${title} is`, `The key parts of ${title}`, `How ${title} works`, `Why ${title} matters`];
  const ids = names.map((n, i) => `${slug(n)}-${i}`);
  return {
    ...base,
    concepts: names.map((name, i) => ({
      id: ids[i],
      name,
      summary: `Placeholder concept for ${title}.`,
      prerequisites: i ? [ids[i - 1]] : [],
      misconceptions: [],
    })),
  };
}

const MAX_CHARS = 30000;
const SUGGESTIONS = ['Algorithms', 'Photosynthesis', 'Fractions', "Newton's laws of motion", 'Supply and demand'];
const LEVELS: { id: StudentLevel; label: string }[] = [
  { id: 'middle', label: 'Middle school' },
  { id: 'high', label: 'High school' },
  { id: 'university', label: 'University intro' },
];

type Tab = 'type' | 'paste';
type Feedback =
  | { kind: 'broad'; suggestions: string[] }
  | { kind: 'thin'; reason: string }
  | { kind: 'declined'; reason: string }
  | { kind: 'error'; reason: string }
  | null;

export function TopicPicker({ onCreated, onCancel }: { onCreated: (topic: Topic) => void; onCancel?: () => void }) {
  const [tab, setTab] = useState<Tab>('type');
  const [topicText, setTopicText] = useState('');
  const [notes, setNotes] = useState('');
  const [notesTitle, setNotesTitle] = useState('');
  const [level, setLevel] = useState<StudentLevel>('high');
  const [loadingFor, setLoadingFor] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState<string | null>(null); // file name while its text is extracted
  const pipRef = useRef<PipHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    pipRef.current?.play(loadingFor ? 'think' : 'idle');
  }, [loadingFor]);

  const tooLong = notes.length > MAX_CHARS;
  const canSubmit = !loadingFor && (tab === 'type' ? !!topicText.trim() : !!notes.trim() && !tooLong);

  async function submit(topicOverride?: string) {
    const isNotes = tab === 'paste' && !topicOverride;
    const topic = topicOverride ?? (isNotes ? notesTitle.trim() : topicText.trim());
    const sourceText = isNotes ? notes.trim() : undefined;
    if (!topic && !sourceText) return;
    setFeedback(null);
    if (SKIP_TOPIC_API) {
      const title = (topic || 'My notes').replace(/^./, (c) => c.toUpperCase());
      onCreated(localTopic(title, level, sourceText));
      return;
    }
    setLoadingFor(topic || 'your notes');
    try {
      const r = await setupTopic({ topic: topic || undefined, sourceText, level });
      if (r.status === 'ok' && r.concepts) {
        const title = (topic || r.title || 'My notes').replace(/^./, (c) => c.toUpperCase());
        onCreated({ id: makeTopicId(title), title, level, concepts: r.concepts, sourceText, createdAt: Date.now() });
        return;
      }
      if (r.status === 'too_broad') setFeedback({ kind: 'broad', suggestions: r.suggestions ?? [] });
      else if (r.status === 'too_thin') setFeedback({ kind: 'thin', reason: r.reason ?? 'Could you add a bit more?' });
      else setFeedback({ kind: 'declined', reason: r.reason ?? "Let's pick a different topic for Rosy." });
    } catch (err) {
      setFeedback({ kind: 'error', reason: err instanceof ApiError ? err.message : 'Something went wrong. Please try again.' });
    } finally {
      setLoadingFor(null);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit) submit();
  };

  async function loadFile(file: File | undefined) {
    if (!file || reading) return;
    setFeedback(null);
    setReading(file.name);
    try {
      const text = await extractText(file);
      setNotes(text);
      if (!notesTitle) setNotesTitle(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    } catch (err) {
      const reason = err instanceof FileReadError ? err.message : "Rosy couldn't read that file. You can paste the text in instead.";
      setFeedback({ kind: 'error', reason });
    } finally {
      setReading(null);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    loadFile(e.dataTransfer.files[0]);
  };

  return (
    <div className="picker">
      <div className="picker__egg">
        <Pip ref={pipRef} stage={1} />
      </div>

      <form className="panel picker__panel" onSubmit={onSubmit} aria-busy={!!loadingFor}>
        <h1 className="picker__title">What do you want to teach Rosy?</h1>

        <div className="tabs" role="tablist" aria-label="How to choose a topic">
          {(['type', 'paste'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`panel-${t}`}
              className={'tab' + (tab === t ? ' is-active' : '')}
              onClick={() => {
                setTab(t);
                setFeedback(null);
              }}
            >
              {t === 'type' ? 'Type a topic' : 'Paste your notes'}
            </button>
          ))}
        </div>

        {tab === 'type' ? (
          <div role="tabpanel" id="panel-type" aria-labelledby="tab-type" className="picker__body">
            <label className="visually-hidden" htmlFor="topic-input">
              Topic
            </label>
            <input
              id="topic-input"
              className="field field--big"
              value={topicText}
              maxLength={200}
              autoFocus
              placeholder="e.g. algorithms, photosynthesis, fractions, the water cycle"
              onChange={(e) => setTopicText(e.target.value)}
            />
            <div className="chips" aria-label="Suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => setTopicText(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div role="tabpanel" id="panel-paste" aria-labelledby="tab-paste" className="picker__body">
            <div
              className={'dropzone' + (dragging ? ' is-dragging' : '')}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <label className="visually-hidden" htmlFor="notes-input">
                Your notes
              </label>
              <textarea
                id="notes-input"
                className="field field--notes"
                value={notes}
                autoFocus
                placeholder="Paste class notes, a textbook section, lecture slides, an article…"
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className="dropzone__bar">
                <button type="button" className="link-btn" disabled={!!reading} onClick={() => fileRef.current?.click()}>
                  <PageIcon /> {reading ? `Reading ${reading}…` : 'Choose a file'}
                </button>
                <span>{reading ? '' : 'PDF, Word, .txt or .md, or drop one here'}</span>
                <span className={'counter' + (tooLong ? ' is-over' : '')} aria-live="polite">
                  {notes.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                </span>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPTED_FILES}
                hidden
                onChange={(e) => {
                  loadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            {tooLong && (
              <p className="picker__note is-warn">
                That's a lot for Rosy! Please trim it to the part you're studying (about {MAX_CHARS.toLocaleString()} characters).
              </p>
            )}
            <label className="picker__label" htmlFor="notes-title">
              Name this topic <span className="muted">(optional; Rosy can suggest one)</span>
            </label>
            <input
              id="notes-title"
              className="field"
              value={notesTitle}
              maxLength={120}
              placeholder="e.g. Unit 3: Cell biology"
              onChange={(e) => setNotesTitle(e.target.value)}
            />
            <p className="picker__note">Your text is sent to the AI to make the cards.</p>
          </div>
        )}

        <fieldset className="levels">
          <legend className="picker__label">Level</legend>
          {LEVELS.map((l) => (
            <label key={l.id} className={'level-opt' + (level === l.id ? ' is-active' : '')}>
              <input type="radio" name="level" value={l.id} checked={level === l.id} onChange={() => setLevel(l.id)} />
              {l.label}
            </label>
          ))}
        </fieldset>

        <div aria-live="polite">
          {loadingFor && <p className="picker__status">Rosy is getting ready to learn about {loadingFor}…</p>}
          {feedback?.kind === 'broad' && (
            <div className="picker__feedback">
              <p>That's a big one! Pick a smaller piece to start with:</p>
              <div className="chips">
                {feedback.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip chip--gold"
                    onClick={() => {
                      setTab('type');
                      setTopicText(s);
                      submit(s);
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(feedback?.kind === 'thin' || feedback?.kind === 'declined' || feedback?.kind === 'error') && (
            <p className={'picker__feedback' + (feedback.kind === 'error' ? ' is-warn' : '')}>{feedback.reason}</p>
          )}
        </div>

        <div className="picker__actions">
          {onCancel && (
            <button type="button" className="btn btn--cream" onClick={onCancel} disabled={!!loadingFor}>
              Back
            </button>
          )}
          <button type="submit" className="btn btn--primary btn--big" disabled={!canSubmit}>
            {loadingFor ? 'Getting ready…' : 'Start teaching Rosy'}
          </button>
        </div>
      </form>
    </div>
  );
}
