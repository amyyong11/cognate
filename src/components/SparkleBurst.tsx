import type { CSSProperties } from 'react';

/** ~10 gold stars bursting outward from the centre of the parent. Re-mount (change `key`) to replay. */
export function SparkleBurst({ count = 10, distance = 140 }: { count?: number; distance?: number }) {
  return (
    <span className="sparkles" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const angle = (360 / count) * i + (i % 2 ? 12 : -6);
        const d = distance * (i % 3 === 0 ? 1 : 0.75);
        return (
          <svg
            key={i}
            className="sparkle"
            viewBox="0 0 20 20"
            style={{ '--a': `${angle}deg`, '--d': `${d}px`, '--delay': `${(i % 4) * 40}ms` } as CSSProperties}
          >
            <path d="M10 0 L12.4 7.6 L20 10 L12.4 12.4 L10 20 L7.6 12.4 L0 10 L7.6 7.6 Z" fill="var(--gold-hi)" />
          </svg>
        );
      })}
    </span>
  );
}
