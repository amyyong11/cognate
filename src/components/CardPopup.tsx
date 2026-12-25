import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card as CardData } from '../../shared/types';
import { Card, CardBack } from './Card';
import { useReducedMotion } from '../pip/useReducedMotion';

interface Props {
  cards: CardData[] | null; // null while the hand is still being written
  onPick: (card: CardData) => void;
  onClose: () => void;
  /** The name of a card's idea, shown on its face. */
  ideaName?: (conceptId: string) => string | undefined;
}

/** How long the chosen card shows its face before the popup goes and the chat starts. */
const REVEAL_MS = 1500;
const LEAVE_MS = 350;

/** Fan position for slot i of n: a gentle arc, tilted out from the middle. */
function fan(i: number, n: number): CSSProperties {
  const off = i - (n - 1) / 2;
  return {
    '--fan-r': `${off * 4}deg`,
    '--fan-y': `${off * off * 3}px`,
    '--fan-z': 10 - Math.round(Math.abs(off)),
    '--deal-delay': `${120 + i * 90}ms`,
    '--deal-x': `${-off * 154}px`, // start stacked in the middle
  } as CSSProperties;
}

/**
 * The card picker: a popup over the meadow. Six cards fly out into a fan behind a
 * burst of gold rays; picking one sends it to the centre, flips it to show the
 * prompt, the rest drop away, and the popup closes into the chat.
 */
export function CardPopup({ cards, onPick, onClose, ideaName }: Props) {
  const reduced = useReducedMotion();
  const [chosen, setChosen] = useState<{ card: CardData; dx: number; dy: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const handRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Esc closes (not mid-reveal).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !chosen) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [chosen, onClose]);

  // Focus the first card once the hand is dealt, so keyboard players can pick.
  useEffect(() => {
    if (cards) handRef.current?.querySelector<HTMLButtonElement>('.card')?.focus({ preventScroll: true });
  }, [cards]);

  const pick = (card: CardData, slot: HTMLElement) => {
    if (chosen) return;
    // Distance from the card to the middle of the hand, so it can fly there.
    const s = slot.getBoundingClientRect();
    const h = handRef.current!.getBoundingClientRect();
    setChosen({ card, dx: h.left + h.width / 2 - (s.left + s.width / 2), dy: h.top + h.height / 2 - (s.top + s.height / 2) });
    const reveal = reduced ? 700 : REVEAL_MS;
    timers.current.push(
      window.setTimeout(() => setLeaving(true), reveal),
      window.setTimeout(() => onPick(card), reveal + LEAVE_MS),
    );
  };

  const n = cards?.length ?? 6;
  return (
    <div
      className={'card-popup' + (chosen ? ' has-chosen' : '') + (leaving ? ' is-leaving' : '')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-popup-title"
    >
      <div className="card-popup__rays" aria-hidden="true" />
      <div className="card-popup__body">
        <h2 id="card-popup-title" className="card-popup__title" key={cards ? 'ready' : 'wait'}>
          {chosen ? 'You drew…' : cards ? 'Pick a card!' : 'Shuffling…'}
        </h2>

        <div className="card-popup__hand" ref={handRef}>
          {cards
            ? cards.map((c, i) => {
                const isChosen = chosen?.card.id === c.id;
                const style = {
                  ...fan(i, n),
                  ...(isChosen ? { '--dx': `${chosen!.dx}px`, '--dy': `${chosen!.dy}px` } : {}),
                  '--gone-delay': `${Math.abs(i - (n - 1) / 2) * 50}ms`,
                } as CSSProperties;
                return (
                  <div
                    key={c.id}
                    className={'card-popup__slot' + (isChosen ? ' is-chosen' : chosen ? ' is-gone' : '')}
                    style={style}
                  >
                    <Card
                      card={c}
                      faceUp={isChosen}
                      idea={ideaName?.(c.conceptId)}
                      disabled={!!chosen}
                      onPick={() => pick(c, handRef.current!.children[i] as HTMLElement)}
                    />
                  </div>
                );
              })
            : Array.from({ length: n }, (_, i) => (
                <div key={i} className="card-popup__slot is-waiting" style={fan(i, n)}>
                  <div className="card card--placeholder" aria-hidden="true">
                    <span className="card__flipper">
                      <CardBack />
                    </span>
                  </div>
                </div>
              ))}
        </div>

        <p className="card-popup__hint">
          {chosen ? 'Now teach it to Rosy!' : cards ? "Whatever you draw, that's what you'll teach Rosy." : 'Rosy is shuffling the deck…'}
        </p>
        {!chosen && (
          <button type="button" className="btn btn--cream card-popup__later" onClick={onClose}>
            Later
          </button>
        )}
      </div>
    </div>
  );
}

/** Shown in the dock when the popup is closed, to bring it back. */
export function CardPopupReopen({ onOpen, ready }: { onOpen: () => void; ready: boolean }) {
  return (
    <section className="panel reopen-cards" aria-label="Cards">
      <p>{ready ? 'Your cards are waiting.' : 'Rosy is shuffling your cards…'}</p>
      <button type="button" className="btn btn--primary btn--big" onClick={onOpen}>
        Pick a card
      </button>
    </section>
  );
}
