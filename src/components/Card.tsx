import type { CSSProperties } from 'react';
import type { Card as CardData } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import { CardEmblem, ClockIcon } from './icons';

/** `retry`: a card the student struggled with, marked on the back too so they can choose it. */
export function CardBack({ retry = false }: { retry?: boolean }) {
  return (
    <div className="card-face card-face--back">
      <div className="card-face__inner">
        <CardEmblem size={64} />
      </div>
      {retry && (
        <span className="review-tag review-tag--retry card-face__retry">
          <ClockIcon size={11} /> Try again
        </span>
      )}
    </div>
  );
}

const LEVEL_RANK: Record<CardData['level'], number> = { recall: 1, explain: 2, connect: 3, apply: 4 };

/** The picture in each card's window: one glyph per level, drawn in gold. */
function LevelArt({ level }: { level: CardData['level'] }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg viewBox="0 0 64 64" className="tc-art__glyph" aria-hidden="true">
      {level === 'recall' && (
        // a lit lantern: remembering it
        <g {...common}>
          <path d="M32 10c-10 0-17 7.5-17 16.5 0 6.5 4 10.5 7 13.5 2 2 3 4 3 6.5h14c0-2.5 1-4.5 3-6.5 3-3 7-7 7-13.5C49 17.5 42 10 32 10z" />
          <path d="M26 52h12M28 57h8" />
          <path d="M32 20v9l5 4" />
        </g>
      )}
      {level === 'explain' && (
        // a speech bubble with lines: saying why
        <g {...common}>
          <path d="M12 16h40a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H30l-10 9v-9h-8a4 4 0 0 1-4-4V20a4 4 0 0 1 4-4z" />
          <path d="M19 26h26M19 34h17" />
        </g>
      )}
      {level === 'connect' && (
        // three ideas joined
        <g {...common}>
          <path d="M20 42 32 20l12 22H20" />
          <circle cx="32" cy="18" r="6" fill="currentColor" />
          <circle cx="18" cy="44" r="6" fill="currentColor" />
          <circle cx="46" cy="44" r="6" fill="currentColor" />
        </g>
      )}
      {level === 'apply' && (
        // a sprout from a seed: using it somewhere new
        <g {...common}>
          <path d="M32 54V30" />
          <path d="M32 34c0-9-7-15-17-15 0 9 7 15 17 15zM32 30c0-8 6-14 16-14 0 8-6 14-16 14z" />
          <path d="M20 54h24" />
        </g>
      )}
      <g fill="currentColor" className="tc-art__sparks">
        <path d="M8 8l1.5 3.5L13 13l-3.5 1.5L8 18l-1.5-3.5L3 13l3.5-1.5z" />
        <path d="M55 48l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" />
      </g>
    </svg>
  );
}

/**
 * The face of a card, laid out like a collectible trading card: a name bar with the
 * idea and its rank, a framed picture window for the level, a type line, and a text
 * box holding the question.
 */
export function CardFront({ card, idea, big = false }: { card: CardData; idea?: string; big?: boolean }) {
  const meta = LEVEL_META[card.level];
  const rank = LEVEL_RANK[card.level];
  return (
    <div className={'card-face card-face--front tc tc--' + card.level + (big ? ' is-big' : '')}>
      <div className="tc-name">
        <span className="tc-name__text">{idea ?? meta.name}</span>
        <span className="tc-rank" aria-label={`Level ${rank} of 4`}>
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={'tc-rank__pip' + (i <= rank ? ' is-on' : '')} />
          ))}
        </span>
      </div>
      <div className="tc-art">
        <LevelArt level={card.level} />
        {card.kind === 'review' && (
          <span className="review-tag tc-art__ribbon">
            <ClockIcon size={11} /> Review
          </span>
        )}
        {card.kind === 'retry' && (
          <span className="review-tag review-tag--retry tc-art__ribbon">
            <ClockIcon size={11} /> Try again
          </span>
        )}
      </div>
      <div className="tc-type">
        <span className="tc-type__level">{meta.name}</span>
        <span className="tc-type__blurb">{meta.blurb}</span>
      </div>
      <div className="tc-text">
        <p className="card-front__prompt">{card.prompt}</p>
      </div>
    </div>
  );
}

/** A flippable card. Face-down unless `faceUp`. */
export function Card({
  card,
  faceUp,
  dimmed,
  disabled,
  onPick,
  style,
  idea,
}: {
  card: CardData;
  idea?: string;
  faceUp: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onPick?: () => void;
  style?: CSSProperties;
}) {
  return (
    <button
      className={'card' + (faceUp ? ' is-up' : '') + (dimmed ? ' is-dimmed' : '')}
      style={style}
      disabled={disabled}
      onClick={onPick}
      aria-label={
        faceUp
          ? `${LEVEL_META[card.level].name} card: ${card.prompt}`
          : card.kind === 'retry'
            ? 'Face-down card: one to try again'
            : 'Face-down card'
      }
    >
      <span className="card__flipper">
        <CardBack retry={card.kind === 'retry'} />
        <CardFront card={card} idea={idea} />
      </span>
    </button>
  );
}
