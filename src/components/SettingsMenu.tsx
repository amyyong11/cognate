import { useEffect, useRef, useState } from 'react';
import { music, TRACKS, type TrackId } from '../audio/music';
import { CheckIcon, GearIcon } from './icons';

const KEY = 'cognate.settings.v1';

interface Settings {
  music: TrackId | 'off';
  volume: number; // 0..1
}

const DEFAULTS: Settings = { music: 'off', volume: 0.5 };

function load(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const id = TRACKS.some((t) => t.id === s.music) ? s.music! : 'off';
    const volume = typeof s.volume === 'number' ? Math.max(0, Math.min(1, s.volume)) : DEFAULTS.volume;
    return { music: id, volume };
  } catch {
    return DEFAULTS;
  }
}

/** The gear button: a small menu to choose the background music and its volume. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(load);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Apply and remember. A saved track resumes on the first click after a reload
  // (browsers block sound until the page has been interacted with).
  useEffect(() => {
    music.setVolume(settings.volume);
    music.play(settings.music === 'off' ? null : settings.music);
    localStorage.setItem(KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const options: { id: Settings['music']; name: string; blurb: string }[] = [
    { id: 'off', name: 'No music', blurb: 'Quiet meadow' },
    ...TRACKS,
  ];

  return (
    <div className="settings-menu" ref={wrapRef}>
      <button className="round-btn" aria-label="Settings" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <GearIcon />
      </button>
      {open && (
        <div className="settings-menu__panel" role="dialog" aria-label="Settings">
          <h2 className="settings-menu__title" id="settings-music">Background music</h2>
          <div className="settings-menu__options" role="radiogroup" aria-labelledby="settings-music">
            {options.map((o) => {
              const on = settings.music === o.id;
              return (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={on}
                  className={'settings-menu__option' + (on ? ' is-active' : '')}
                  onClick={() => setSettings((s) => ({ ...s, music: o.id }))}
                >
                  <span className="settings-menu__check" aria-hidden="true">
                    {on && <CheckIcon />}
                  </span>
                  <span className="settings-menu__text">
                    <span className="settings-menu__name">{o.name}</span>
                    <span className="settings-menu__blurb">{o.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <label className="settings-menu__volume">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.volume * 100)}
              disabled={settings.music === 'off'}
              onChange={(e) => setSettings((s) => ({ ...s, volume: Number(e.target.value) / 100 }))}
            />
          </label>
        </div>
      )}
    </div>
  );
}
