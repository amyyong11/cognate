// Inline SVG icons (no emoji in the UI).
import { useId, type SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size: number, rest: SVGProps<SVGSVGElement>) => ({
  width: size,
  height: size,
  'aria-hidden': true as const,
  focusable: false as const,
  ...rest,
});

/** Small chibi deer face used as the app logo. */
export function DeerFaceIcon({ size = 32, ...rest }: P) {
  return (
    <svg viewBox="0 0 40 40" {...base(size, rest)}>
      {/* antler nubs */}
      <path d="M12 9 L10 3 M12 7 L8 5 M28 9 L30 3 M28 7 L32 5" stroke="#f3d77e" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {/* ears */}
      <ellipse cx="7" cy="15" rx="5" ry="3" transform="rotate(-25 7 15)" fill="#c98a4f" />
      <ellipse cx="33" cy="15" rx="5" ry="3" transform="rotate(25 33 15)" fill="#c98a4f" />
      {/* head */}
      <ellipse cx="20" cy="21" rx="11" ry="12" fill="#c98a4f" />
      <ellipse cx="20" cy="27" rx="6.5" ry="5.5" fill="#f3e2c4" />
      {/* eyes */}
      <circle cx="15.5" cy="19" r="2.2" fill="#33200f" />
      <circle cx="24.5" cy="19" r="2.2" fill="#33200f" />
      <circle cx="16.2" cy="18.3" r="0.7" fill="#fff" />
      <circle cx="25.2" cy="18.3" r="0.7" fill="#fff" />
      <ellipse cx="20" cy="25.5" rx="2" ry="1.4" fill="#33200f" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 16, ...rest }: P) {
  return (
    <svg viewBox="0 0 16 16" {...base(size, rest)}>
      <path d="M3.5 6 L8 10.5 L12.5 6" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function GearIcon({ size = 22, ...rest }: P) {
  return (
    <svg viewBox="0 0 24 24" {...base(size, rest)}>
      <path
        fill="currentColor"
        d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.5 7.5 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4z"
        transform="translate(-1 0)"
      />
    </svg>
  );
}

export function ClockIcon({ size = 14, ...rest }: P) {
  return (
    <svg viewBox="0 0 16 16" {...base(size, rest)}>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 4.5 V8 L10.5 9.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function PageIcon({ size = 14, ...rest }: P) {
  return (
    <svg viewBox="0 0 16 16" {...base(size, rest)}>
      <path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M5.5 8h5M5.5 10.5h5M5.5 5.5h2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function PlusIcon({ size = 14, ...rest }: P) {
  return (
    <svg viewBox="0 0 16 16" {...base(size, rest)}>
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function SendIcon({ size = 18, ...rest }: P) {
  return (
    <svg viewBox="0 0 20 20" {...base(size, rest)}>
      <path d="M3 10 L17 3 L13 17 L10 11 Z" fill="currentColor" />
    </svg>
  );
}

/** Card-back emblem: gold-ringed "?" with a two-leaf sprout on top, in shiny gradient gold. */
export function CardEmblem({ size = 72, ...rest }: P) {
  const id = useId().replace(/:/g, '');
  const gold = `url(#g${id})`;
  return (
    <svg viewBox="0 0 80 92" {...base(size, rest)} width={size} height={(size * 92) / 80}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.3" stopColor="#f3d77e" />
          <stop offset="0.5" stopColor="#c99a2e" />
          <stop offset="0.7" stopColor="#f8de86" />
          <stop offset="1" stopColor="#b08619" />
        </linearGradient>
      </defs>
      {/* sprout */}
      <path d="M40 22 V12" stroke={gold} strokeWidth="3" strokeLinecap="round" />
      <path d="M40 13 C33 13 28 9 27 3 C34 3 39 7 40 13 Z" fill={gold} />
      <path d="M40 11 C46 11 51 7 52 1 C45 1 41 5 40 11 Z" fill={gold} />
      {/* ring */}
      <circle cx="40" cy="56" r="32" fill="var(--choc-deep)" stroke={gold} strokeWidth="5" />
      <circle cx="40" cy="56" r="25" fill="none" stroke="var(--gold)" strokeWidth="1.5" strokeDasharray="3 4" />
      <text x="40" y="69" textAnchor="middle" fontFamily="Fredoka, sans-serif" fontWeight="700" fontSize="38" fill={gold}>
        ?
      </text>
    </svg>
  );
}

export function CheckIcon({ size = 13, ...rest }: P) {
  return (
    <svg viewBox="0 0 16 16" {...base(size, rest)}>
      <path d="M3 8.5 L6.5 12 L13 4.5" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
