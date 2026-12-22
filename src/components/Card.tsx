import type { CSSProperties } from 'react';
import type { Card as CardData } from '../../shared/types';
import { LEVEL_META } from '../learning/config';
import { CardEmblem, ClockIcon } from './icons';

export function CardBack() {
  return (
    <div className="card-face card-face--back">
      <div className="card-face__inner">
        <CardEmblem size={64} />
      </div>
    </div>
  );
}

export function CardFront({ card, big = false }: { card: CardData; big?: boolean }) {
  const meta = LEVEL_META[card.level];
  return (
    <div className={'card-face card-face--front' + (big ? ' is-big' : '')} style={{ '--lvl': meta.color } as CSSProperties}>
      <div className="card-front__tags">
        <span className="level-pill">{meta.name}</span>
        {card.kind === 'review' && (
          <span className="review-tag">
            <ClockIcon size={12} /> Review
          </span>
        )}
      </div>
      {big && <span className="card-front__drew">You drew…</span>}
      <p className="card-front__prompt">{card.prompt}</p>
      {big && <span className="card-front__cta">Now teach it to Rosy!</span>}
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
}: {
  card: CardData;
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
      aria-label={faceUp ? `${LEVEL_META[card.level].name} card: ${card.prompt}` : 'Face-down card'}
    >
      <span className="card__flipper">
        <CardBack />
        <CardFront card={card} />
      </span>
    </button>
  );
}
