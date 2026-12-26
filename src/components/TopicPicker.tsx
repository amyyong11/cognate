import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import type { Card, SourceFile, StudentLevel, Topic } from '../../shared/types';
import { ApiError, CancelledError, setupTopic } from '../api/client';
import { Pip, type PipHandle } from '../pip/Pip';
import { makeTopicId } from '../state/store';
import { PageIcon, UploadIcon } from './icons';
import { ACCEPTED_FILES, FileReadError, fileSize, prepareSourceFile } from '../files/sourceFile';
import { ConceptReview } from './ConceptReview';
import { ReadingProgress } from './ReadingProgress';
import bundledAlgorithms from '../content/algorithms.json';

/** The built-in example: runs entirely offline and never calls the AI (see isSampleTopic). */
function sampleTopic(level: StudentLevel): Topic {
  return {
    id: makeTopicId('Algorithms'),
    title: 'Algorithms',
    level,
    concepts: bundledAlgorithms.concepts,
    // The sample's 20 cards (every idea at every level) are written in advance, so the
    // review screen shows them straight away instead of asking the AI to write them.
    deck: bundledAlgorithms.cards.map(
      (c): Card => ({ ...(c as Omit<Card, 'kind' | 'source'>), kind: 'learn', source: 'bundled', reason: 'From the sample notes' }),
    ),
    sample: true,
    createdAt: Date.now(),
  };
}

const MAX_CHARS = 30000;
const LEVELS: { id: StudentLevel; label: string }[] = [
  { id: 'middle', label: 'Middle school' },
  { id: 'high', label: 'High school' },
  { id: 'university', label: 'University' },
];

type Feedback =
  | { kind: 'thin'; reason: string }
  | { kind: 'declined'; reason: string }
  | { kind: 'error'; reason: string }
  | null;

export function TopicPicker({
  onCreated,
  onCancel,
  onDraftTitle,
}: {
  onCreated: (topic: Topic) => void;
  onCancel?: () => void;
  /** The new topic's name once the notes are read (null before then), for the nav bar. */
  onDraftTitle?: (title: string | null) => void;
}) {
  const [notes, setNotes] = useState('');
  const [notesTitle, setNotesTitle] = useState('');
  const [level, setLevel] = useState<StudentLevel>('university');
  const [loadingFor, setLoadingFor] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState<string | null>(null); // file name while it's being prepared
  /** A file the student attached: sent to the AI as a document, not pasted as text. */
  const [attached, setAttached] = useState<{ source: SourceFile; size: number } | null>(null);
  /** The ideas the AI found in the notes, shown for review and editing before teaching. */
  const [review, setReview] = useState<{ topic: Topic; label: string } | null>(null);
  const reviewTitle = review?.topic.title ?? null;
  useEffect(() => {
    onDraftTitle?.(reviewTitle);
  }, [reviewTitle, onDraftTitle]);
  useEffect(() => () => onDraftTitle?.(null), [onDraftTitle]);
  const pipRef = useRef<PipHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    pipRef.current?.play(loadingFor ? 'think' : 'idle');
  }, [loadingFor]);

  const tooLong = notes.length > MAX_CHARS;
  const canSubmit = !loadingFor && !reading && (!!notes.trim() || !!attached) && !tooLong;

  async function submit() {
    const topic = notesTitle.trim();
    const sourceText = notes.trim() || undefined;
    const sourceFile = attached?.source;
    if (!sourceText && !sourceFile) return;
    setFeedback(null);
    setLoadingFor(sourceFile ? sourceFile.name : 'your notes');
    const ctrl = (abortRef.current = new AbortController());
    try {
      const r = await setupTopic({ topic: topic || undefined, sourceText, sourceFile, level }, ctrl.signal);
      if (r.status === 'ok' && r.concepts) {
        const title = (topic || r.title || 'My notes').replace(/^./, (c) => c.toUpperCase());
        setReview({
          label: sourceFile?.name ?? 'your notes',
          topic: {
            id: makeTopicId(title),
            title,
            level,
            concepts: r.concepts,
            sourceText,
            sourceFileName: sourceFile?.name,
            createdAt: Date.now(),
          },
        });
        return;
      }
      if (r.status === 'too_broad') {
        setFeedback({ kind: 'thin', reason: "That covers a lot! Try uploading just the part you're studying right now." });
      } else if (r.status === 'too_thin') setFeedback({ kind: 'thin', reason: r.reason ?? 'Could you add a bit more?' });
      else setFeedback({ kind: 'declined', reason: r.reason ?? "Let's pick a different topic for Rosy." });
    } catch (err) {
      if (err instanceof CancelledError) return;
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
      setAttached({ source: await prepareSourceFile(file), size: file.size });
      if (!notesTitle) setNotesTitle(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    } catch (err) {
      const reason = err instanceof FileReadError ? err.message : "We couldn't read that file. You can paste the text in instead.";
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

      {review ? (
        <ConceptReview
          draft={review.topic}
          sourceLabel={review.label}
          onBack={() => setReview(null)}
          onStart={(t) => onCreated({ ...t, id: makeTopicId(t.title) })}
          onTitleChange={onDraftTitle}
        />
      ) : loadingFor ? (
        <ReadingProgress
          name={loadingFor}
          isFile={!!attached}
          onCancel={() => abortRef.current?.abort()}
        />
      ) : (
      <form className="panel picker__panel" onSubmit={onSubmit}>
        <h1 className="picker__title">What do you want to teach Rosy?</h1>
        <p className="picker__lead">Upload your class notes and we'll turn them into cards for you to teach Rosy.</p>

        <div className="picker__body">
          {/* Option 1: upload a file (the AI reads it directly) */}
          <div
            className={'upload' + (dragging ? ' is-dragging' : '') + (attached ? ' has-file' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {attached ? (
              <div className="attachment">
                <span className="attachment__icon" aria-hidden="true">
                  <PageIcon size={22} />
                </span>
                <span className="attachment__text">
                  <span className="attachment__name">{attached.source.name}</span>
                  <span className="attachment__size">{fileSize(attached.size)} · ready</span>
                </span>
                <button
                  type="button"
                  className="link-btn attachment__remove"
                  aria-label={`Remove ${attached.source.name}`}
                  onClick={() => setAttached(null)}
                >
                  Remove
                </button>
              </div>
            ) : (
              <>
                <span className="upload__icon" aria-hidden="true">
                  <UploadIcon size={30} />
                </span>
                <span className="upload__title">{reading ? `Opening ${reading}…` : 'Drop your notes file here'}</span>
                <span className="upload__hint">PDF, Word (.docx), .txt or .md, up to 20 MB</span>
                <button
                  type="button"
                  className="btn btn--primary upload__btn"
                  disabled={!!reading}
                  onClick={() => fileRef.current?.click()}
                >
                  <UploadIcon size={18} /> Choose a file
                </button>
              </>
            )}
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

          <div className="or-divider" aria-hidden="true">
            <span>{attached ? 'and, if you like' : 'or'}</span>
          </div>

          {/* Option 2: paste text (or add to the file) */}
          <label className="picker__label" htmlFor="notes-input">
            {attached ? 'Add a note' : 'Paste your notes'}{' '}
            <span className="muted">{attached ? '(optional)' : '(instead of a file)'}</span>
          </label>
          <div className="paste">
            <textarea
              id="notes-input"
              className="field field--notes"
              value={notes}
              placeholder={
                attached
                  ? 'e.g. "Focus on chapter 3", or extra notes to go with the file'
                  : 'Paste class notes, a textbook section, lecture slides…'
              }
              onChange={(e) => setNotes(e.target.value)}
            />
            <span className={'paste__counter counter' + (tooLong ? ' is-over' : '')} aria-live="polite">
              {notes.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </span>
          </div>
          {tooLong && (
            <p className="picker__note is-warn">
              That's a lot of notes! Please trim it to the part you're studying (about {MAX_CHARS.toLocaleString()} characters).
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
          <p className="picker__note">
            {attached ? 'Your file and notes are sent to the AI, which reads them directly.' : 'Your text is sent to the AI to make the cards.'}{' '}
            You'll get to check the cards it makes before teaching starts.
          </p>
        </div>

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
          {(feedback?.kind === 'thin' || feedback?.kind === 'declined' || feedback?.kind === 'error') && (
            <p className={'picker__feedback' + (feedback.kind === 'error' ? ' is-warn' : '')}>{feedback.reason}</p>
          )}
        </div>

        <div className="picker__actions">
          <button
            type="button"
            className="link-btn picker__sample"
            onClick={() => setReview({ topic: sampleTopic(level), label: 'the sample Algorithms notes' })}
          >
            No notes handy? Try with sample notes
          </button>
          {onCancel && (
            <button type="button" className="btn btn--cream" onClick={onCancel}>
              Back
            </button>
          )}
          <button type="submit" className="btn btn--primary btn--big" disabled={!canSubmit}>
            Make my cards
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
