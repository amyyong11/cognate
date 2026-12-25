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

export function UploadIcon({ size = 18, ...rest }: P) {
  return (
    <svg viewBox="0 0 24 24" {...base(size, rest)}>
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14.5v3a2.5 2.5 0 0 0 2.5 2.5h11a2.5 2.5 0 0 0 2.5-2.5v-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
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

export function SearchIcon({ size = 18, ...rest }: P) {
  return (
    <svg viewBox="0 0 20 20" {...base(size, rest)}>
      <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M12.8 12.8 17 17" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function PencilIcon({ size = 16, ...rest }: P) {
  return (
    <svg viewBox="0 0 20 20" {...base(size, rest)}>
      <path
        d="M4 16l1-4 8.5-8.5a2 2 0 0 1 3 3L8 15l-4 1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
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

// ---------- Growth stage icons (evolution meter) ----------
const FUR = '#e2a873';
const FUR_DARK = '#c98a4f';
const MUZZLE = '#fbe9d2';
const ANTLER = '#9a6a3f';
const PINK = '#f28bb0';

/** Chibi deer head for the stage icons. Antlers and extras are drawn by the caller. */
function DeerHead({ y = 0 }: { y?: number }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <ellipse cx="8" cy="19" rx="5.5" ry="3.2" transform="rotate(-28 8 19)" fill={FUR_DARK} />
      <ellipse cx="32" cy="19" rx="5.5" ry="3.2" transform="rotate(28 32 19)" fill={FUR_DARK} />
      <ellipse cx="8.6" cy="19" rx="3" ry="1.6" transform="rotate(-28 8.6 19)" fill="#f6c9b0" />
      <ellipse cx="31.4" cy="19" rx="3" ry="1.6" transform="rotate(28 31.4 19)" fill="#f6c9b0" />
      <ellipse cx="20" cy="24" rx="11" ry="11" fill={FUR} />
      <ellipse cx="20" cy="29.5" rx="6" ry="4.6" fill={MUZZLE} />
      <circle cx="15.5" cy="23" r="2.1" fill="#33200f" />
      <circle cx="24.5" cy="23" r="2.1" fill="#33200f" />
      <circle cx="16.1" cy="22.4" r="0.7" fill="#fff" />
      <circle cx="25.1" cy="22.4" r="0.7" fill="#fff" />
      <ellipse cx="20" cy="28" rx="1.7" ry="1.2" fill="#33200f" />
      <ellipse cx="12.5" cy="27" rx="1.8" ry="1.1" fill={PINK} opacity="0.55" />
      <ellipse cx="27.5" cy="27" rx="1.8" ry="1.1" fill={PINK} opacity="0.55" />
    </g>
  );
}

const Bow = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0 L-4.5 -3 L-4.5 3 Z M0 0 L4.5 -3 L4.5 3 Z" fill={PINK} />
    <circle r="1.5" fill="#e0628f" />
  </g>
);

/** One small icon per growth stage: egg → hatchling → baby → juvenile → adult → guardian. */
export function StageIcon({ stage, size = 30, ...rest }: P & { stage: number }) {
  return (
    <svg viewBox="0 0 40 40" {...base(size, rest)}>
      {stage === 1 && (
        <>
          <ellipse cx="20" cy="22" rx="11" ry="14" fill="#fbf1e2" />
          <circle cx="15" cy="17" r="2" fill="#f0b98a" />
          <circle cx="24" cy="23" r="2.6" fill="#f0b98a" />
          <circle cx="16" cy="28" r="1.6" fill="#f0b98a" />
          <path d="M9.5 27 l3.5 -3 l3.5 3 l3.5 -3 l3.5 3 l3.5 -3 l3.5 3 C30 33 26 36 20 36 C14 36 10 33 9.5 27 Z" fill="#e9b588" />
          <Bow x={25} y={9} />
        </>
      )}
      {stage === 2 && (
        <>
          <DeerHead y={-2} />
          <path d="M7 27 l3.5 -3 l3.5 3 l3.5 -3 l3.5 3 l3.5 -3 l3.5 3 l3.5 -3 l3.5 3 C33 34 27 38 20 38 C13 38 7.5 34 7 27 Z" fill="#fbf1e2" />
          <circle cx="14" cy="32" r="1.6" fill="#f0b98a" />
          <circle cx="25" cy="33" r="2" fill="#f0b98a" />
        </>
      )}
      {stage >= 3 && <DeerHead y={1} />}
      {stage === 3 && <Bow x={27} y={13} />}
      {stage === 4 && (
        <path d="M15 15 L13 8 M13.5 10 L10.5 8.5 M25 15 L27 8 M26.5 10 L29.5 8.5" stroke={ANTLER} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      )}
      {stage >= 5 && (
        <path
          d="M15 15 L12 5 M13 8 L8 6 M12.6 6.4 L14.5 2 M25 15 L28 5 M27 8 L32 6 M27.4 6.4 L25.5 2"
          stroke={ANTLER}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
      )}
      {stage === 5 && <Bow x={20} y={36} />}
      {stage === 6 && (
        <>
          {[[8, 6], [14.5, 2], [32, 6], [25.5, 2]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="2.3" fill={PINK} />
          ))}
          <path d="M20 13.5 l1.2 2.6 l2.8 0.3 l-2.1 1.9 l0.6 2.8 l-2.5 -1.4 l-2.5 1.4 l0.6 -2.8 l-2.1 -1.9 l2.8 -0.3 Z" fill="#f3d77e" stroke="#b08619" strokeWidth="0.6" />
        </>
      )}
    </svg>
  );
}

/** Gold swash under the "Cognate" wordmark: two curls meeting at a small diamond. */
export function WordmarkFlourish(props: SVGProps<SVGSVGElement>) {
  const id = useId().replace(/:/g, '');
  const gold = `url(#f${id})`;
  return (
    <svg viewBox="0 0 120 14" aria-hidden="true" focusable="false" {...props}>
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b08619" />
          <stop offset="0.25" stopColor="#f8de86" />
          <stop offset="0.5" stopColor="#fff3c4" />
          <stop offset="0.75" stopColor="#f8de86" />
          <stop offset="1" stopColor="#b08619" />
        </linearGradient>
      </defs>
      <path
        d="M4 9 C10 3 16 3 18 6 C20 9 16 11 14 8 M18 6 C30 10 44 9 54 7 M116 9 C110 3 104 3 102 6 C100 9 104 11 106 8 M102 6 C90 10 76 9 66 7"
        stroke={gold}
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M60 3 L64 7 L60 11 L56 7 Z" fill={gold} />
    </svg>
  );
}
