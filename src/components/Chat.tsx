import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Card, ChatMessage } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import type { ChatEnd } from '../state/useChat';
import { CheckIcon, ClockIcon, SendIcon } from './icons';

/** The conversation log: left side of the chat window docked at the bottom. */
export function ChatPanel({
  card,
  messages,
  thinking,
  covered,
}: {
  card: Card;
  messages: ChatMessage[];
  thinking: boolean;
  covered: string[];
}) {
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, thinking]);

  const meta = LEVEL_META[card.level];
  return (
    <div className="chat" style={{ '--lvl': meta.color } as CSSProperties}>
      <div className="chat__card">
        <span className="level-pill">{meta.name}</span>
        {card.kind === 'review' && (
          <span className="review-tag">
            <ClockIcon size={12} /> Review
          </span>
        )}
        <span className="chat__prompt">{card.prompt}</span>
      </div>
      <Notebook card={card} covered={covered} />
      <div className="chat__log" ref={logRef} role="log" aria-live="polite" aria-label="Conversation with Rosy">
        {messages.map((m, i) => (
          <div key={i} className={`bubble bubble--${m.role}`}>
            {m.role === 'pip' && <span className="bubble__who">Rosy</span>}
            {m.text}
          </div>
        ))}
        {thinking && (
          <div className="bubble bubble--pip bubble--thinking">
            <span className="bubble__who">Rosy</span>
            Rosy is thinking
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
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
  wrapped: "Rosy learned a lot, and it's still curious. Those ideas will come back in a later hand.",
};

/** Right side of the chat window: where the student teaches. */
export function ChatInput({
  disabled,
  ended,
  onSend,
  onDraw,
}: {
  disabled: boolean;
  ended: ChatEnd;
  onSend: (text: string) => void;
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
          <label className="teach__label" htmlFor="teach-input">
            Teach Rosy in your own words
          </label>
          <textarea
            id="teach-input"
            ref={taRef}
            className="teach__input"
            rows={3}
            value={text}
            maxLength={2000}
            placeholder="Explain it like you're teaching a friend… (Enter to send)"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
          />
          <div className="teach__actions">
            <button className="btn btn--cream" onClick={onDraw}>
              Draw new cards
            </button>
            <button className="btn btn--primary btn--big" onClick={send} disabled={disabled || !text.trim()}>
              <SendIcon /> Send
            </button>
          </div>
        </>
      )}
    </section>
  );
}
