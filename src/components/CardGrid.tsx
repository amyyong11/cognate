import type { Card as CardData } from '../../shared/types';
import { Card, CardBack } from './Card';

interface Props {
  cards: CardData[] | null; // null while the hand is still being written
  heading: string;
  locked: boolean;
  onPick: (card: CardData) => void;
}

/** 3×2 grid of face-down cards. The deal/shuffle animation arrives in step 3. */
export function CardGrid({ cards, heading, locked, onPick }: Props) {
  return (
    <section className="panel bottom-panel card-area" aria-labelledby="card-heading">
      <h2 id="card-heading" className={'card-area__heading' + (cards ? '' : ' is-shuffling')}>
        {heading}
      </h2>
      <div className="card-grid">
        {cards
          ? cards.map((c) => <Card key={c.id} card={c} faceUp={false} disabled={locked} onPick={() => onPick(c)} />)
          : Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="card card--placeholder" aria-hidden="true">
                <span className="card__flipper">
                  <CardBack />
                </span>
              </div>
            ))}
      </div>
    </section>
  );
}
