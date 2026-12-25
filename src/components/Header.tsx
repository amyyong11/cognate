import { useEffect, useRef, useState } from 'react';
import { ChevronDownIcon, DeerFaceIcon, GearIcon, PageIcon, PlusIcon, WordmarkFlourish } from './icons';

export interface TopicMenuItem {
  id: string;
  title: string;
  fromNotes: boolean;
}

interface Props {
  currentTitle: string;
  topics: TopicMenuItem[];
  activeTopicId: string | null;
  onSelectTopic: (id: string) => void;
  onNewTopic: () => void;
  onSettings: () => void;
  /** The Cognate logo: back to the home (topic picker) screen. */
  onHome: () => void;
  /** Toggle the growth preview (test mode). Hidden when undefined. */
  onPreview?: () => void;
  previewing?: boolean;
  /** Toggle the topic stats page. Hidden when undefined. */
  onStats?: () => void;
  statsOpen?: boolean;
}

export function Header({ currentTitle, topics, activeTopicId, onSelectTopic, onNewTopic, onSettings, onHome, onPreview, previewing = false, onStats, statsOpen = false }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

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

  return (
    <header className="header">
      <button type="button" className="header__brand" onClick={onHome} aria-label="Cognate home">
        <DeerFaceIcon size={36} />
        <span className="wordmark">
          <span className="header__name">Cognate</span>
          <WordmarkFlourish className="wordmark__flourish" />
        </span>
      </button>

      <div className="header__right">
        {onStats && (
          <button className="btn btn--cream" aria-pressed={statsOpen} onClick={onStats}>
            {statsOpen ? 'Back to Rosy' : 'Topic stats'}
          </button>
        )}
        {onPreview && (
          <button className="btn btn--cream preview-btn" aria-pressed={previewing} onClick={onPreview}>
            {previewing ? 'Exit preview' : 'Watch Rosy grow'}
          </button>
        )}
        <div className="topic-menu" ref={wrapRef}>
          <button
            className="btn btn--cream topic-menu__button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="topic-menu__label">Topic:</span> {currentTitle}
            <ChevronDownIcon />
          </button>
          {open && (
            <div className="topic-menu__list" role="menu">
              {topics.map((t) => (
                <button
                  key={t.id}
                  role="menuitemradio"
                  aria-checked={t.id === activeTopicId}
                  className={'topic-menu__item' + (t.id === activeTopicId ? ' is-active' : '')}
                  onClick={() => {
                    setOpen(false);
                    onSelectTopic(t.id);
                  }}
                >
                  {t.fromNotes && <PageIcon className="topic-menu__page" />}
                  <span>{t.title}</span>
                </button>
              ))}
              <button
                role="menuitem"
                className="topic-menu__item topic-menu__item--new"
                onClick={() => {
                  setOpen(false);
                  onNewTopic();
                }}
              >
                <PlusIcon /> New topic
              </button>
            </div>
          )}
        </div>

        <button className="round-btn" aria-label="Settings" onClick={onSettings}>
          <GearIcon />
        </button>
      </div>
    </header>
  );
}
