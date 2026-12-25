import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Card } from '../../shared/types';
import { LEVEL_META, levelVars } from '../learning/config';
import type { ChatEnd } from '../state/useChat';
import { CheckIcon, ClockIcon, SendIcon } from './icons';

/** The card being taught and Rosy's notebook, as one slim strip across the top of the
 * chat window. The conversation itself is spoken in the meadow (bubbles beside Rosy). */
export function ChatPanel({ card, covered }: { card: Card; covered: string[] }) {
  const meta = LEVEL_META[card.level];
  return (
    <div className="chat" style={levelVars(card.level) as CSSProperties}>
      <div className="chat__card">
        <span className="level-pill">{meta.name}</span>
        {card.kind === 'review' && (
          <span className="review-tag">
            <ClockIcon size={12} /> Review
          </span>
        )}
        {card.kind === 'retry' && (
          <span className="review-tag review-tag--retry">
            <ClockIcon size={12} /> Try again
          </span>
        )}
        <span className="chat__prompt">{card.prompt}</span>
      </div>
      <div className="chat__notes">
        <span className="chat__notes-label">Rosy's notebook:</span>
        <Notebook card={card} covered={covered} />
      </div>
    </div>
  );
}

/** Rosy's notebook: one chip per key point, filled in as the student explains it. */
function Notebook({ card, covered }: { card: Card; covered: string[] }) {
  const done = card.keyPoints.filter((k) => covered.includes(k.id)).length;
  return (
    <ul className="notebook" aria-label={`Rosy's notebook: ${done} of ${card.keyPoints.length} ideas explained`}>
      {card.keyPoints.map((k) => {
        const isDone = covered.includes(k.id);
        return (
          <li key={k.id} className={'nb-chip' + (isDone ? ' is-done' : '')}>
            {isDone && <CheckIcon />}
            {k.label}
            <span className="visually-hidden">{isDone ? ' (explained)' : ' (not yet)'}</span>
          </li>
        );
      })}
    </ul>
  );
}

const END_TEXT: Record<Exclude<ChatEnd, null>, string> = {
  'taught-back': 'Rosy learned it! Draw new cards to keep teaching.',
  wrapped: "Rosy learned a lot, and she's still curious. The bits she missed will come back in a later hand.",
};

/** Right side of the chat window: where the student teaches. */
export function ChatInput({
  disabled,
  ended,
  hasSpoken,
  onSend,
  onDone,
  onDraw,
}: {
  disabled: boolean;
  ended: ChatEnd;
  /** Has the student said anything yet? Before that, finishing just skips the card. */
  hasSpoken: boolean;
  onSend: (text: string) => void;
  onDone: () => void;
  onDraw: () => void;
}) {
  const [text, setText] = useState('');
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!disabled && !ended) taRef.current?.focus();
  }, [disabled, ended]);

  const send = () => {
    if (!text.trim() || disabled) return;
    onSend(text);
    setText('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <section className="teach" aria-label="Teach Rosy">
      {ended ? (
        <div className="teach__ended">
          <p>{END_TEXT[ended]}</p>
          <button className="btn btn--primary btn--big" onClick={onDraw}>
            Draw new cards
          </button>
        </div>
      ) : (
        <>
          <label className="sr-only" htmlFor="teach-input">
            Teach Rosy in your own words
          </label>
          <textarea
            id="teach-input"
            ref={taRef}
            className="teach__input"
            rows={3}
            value={text}
            maxLength={2000}
            placeholder="Talk it through with Rosy: explain, give examples, ask what she thinks… (Enter to send, Shift+Enter for a new line)"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
          />
          <div className="teach__actions">
            <button className="btn btn--primary btn--big" onClick={send} disabled={disabled || !text.trim()}>
              <SendIcon /> Send
            </button>
            {hasSpoken ? (
              <button className="btn btn--cream" onClick={onDone} disabled={disabled}>
                I'm done teaching
              </button>
            ) : (
              <button className="btn btn--cream" onClick={onDraw}>
                Pick another card
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
