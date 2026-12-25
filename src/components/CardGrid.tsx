import type { CSSProperties } from 'react';
import type { Card as CardData } from '../../shared/types';
import { Card, CardBack } from './Card';

interface Props {
  cards: CardData[] | null; // null while the hand is still being written
  heading: string;
  locked: boolean;
  onPick: (card: CardData) => void;
}

/** Fan position for slot i of n: a gentle arc, tilted out from the middle. */
function fan(i: number, n: number): CSSProperties {
  const off = i - (n - 1) / 2;
  return { '--fan-r': `${off * 3.5}deg`, '--fan-y': `${off * off * 2.6}px`, '--fan-z': 10 - Math.round(Math.abs(off)) } as CSSProperties;
}

/** A hand of face-down portrait cards, fanned in one row. */
export function CardGrid({ cards, heading, locked, onPick }: Props) {
  const n = cards?.length ?? 6;
  return (
    <section className="panel bottom-panel card-area" aria-labelledby="card-heading">
      <h2 id="card-heading" className={'card-area__heading' + (cards ? '' : ' is-shuffling')}>
        {heading}
      </h2>
      <div className="card-hand">
        {cards
          ? cards.map((c, i) => (
              <div key={c.id} className="card-hand__slot" style={fan(i, n)}>
                <Card card={c} faceUp={false} disabled={locked} onPick={() => onPick(c)} />
              </div>
            ))
          : Array.from({ length: n }, (_, i) => (
              <div key={i} className="card-hand__slot" style={fan(i, n)}>
                <div className="card card--placeholder" aria-hidden="true">
                  <span className="card__flipper">
                    <CardBack />
                  </span>
                </div>
              </div>
            ))}
      </div>
    </section>
  );
}
