import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, CardOutcome, DepthScore, GrowthStage, SaveFile, Topic, TopicProgress } from '../shared/types';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { Backdrop, EvolutionMeter, ReplyBubble, SpeechBox, World } from './components/Scene';
import { StatsPage } from './components/StatsPage';
import { CardPopup, CardPopupReopen } from './components/CardPopup';
import { ChatInput, ChatPanel } from './components/Chat';
import { TopicPicker } from './components/TopicPicker';
import { ConceptReview } from './components/ConceptReview';
import { GrowthPreview } from './components/GrowthPreview';
import { DebugPanel, DebugSection } from './components/DebugPanel';
import { Pip, type PipHandle } from './pip/Pip';
import { LEVEL_META, MAX_STAGE, STAGE_NAMES } from './learning/config';
import { applyOutcome, stageFor } from './learning/levels';
import { gameNow } from './learning/memory';
import { buildHand, handIsStale } from './learning/hand';
import { loadSave, newProgress, writeSave } from './state/store';
import { useChat } from './state/useChat';

type Phase = 'pick' | 'chat';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** How long the "Rosy grew into…" banner stays before fading out. */
const BANNER_MS = 2600;

const grewInto = (s: GrowthStage) => {
  const name = STAGE_NAMES[s - 1];
  return `Rosy grew into ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}!`;
};

const SESSION_TOPICS_KEY = 'cognate.sessionTopics';

export default function App() {
  const [save, setSave] = useState<SaveFile>(loadSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => writeSave(save), [save]);

  const entry = save.activeTopicId ? save.topics[save.activeTopicId] : undefined;
  const topic = entry?.topic ?? null;
  const progress = entry?.progress ?? null;
  const [pickerOpen, setPickerOpen] = useState(true); // the app opens on the start page
  const [statsOpen, setStatsOpen] = useState(false); // the topic stats page
  const [cardsListOpen, setCardsListOpen] = useState(false); // the topic's cards, to see and edit
  /** While making a new topic: its name once the notes are read, shown in the nav bar. */
  const [draftTitle, setDraftTitle] = useState<string | null>(null);

  // Re-render once a minute so review times ("in 3 h", "Now") stay current.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // Topics made in this session (this browser tab). The nav menu lists only these, plus
  // whatever is open, so old saved topics don't pile up. sessionStorage clears with the tab.
  const [sessionTopics, setSessionTopics] = useState<string[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_TOPICS_KEY) ?? '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => sessionStorage.setItem(SESSION_TOPICS_KEY, JSON.stringify(sessionTopics)), [sessionTopics]);

  const [phase, setPhase] = useState<Phase>('pick');
  const [cardsOpen, setCardsOpen] = useState(true); // the card popup, during the pick phase
  const [hand, setHand] = useState<Card[] | null>(null); // null = still being written ("Shuffling…")
  // The "Rosy grew into…" banner is temporary: it pops in, stays a moment, fades out.
  const [banner, setBannerState] = useState<{ text: string; leaving: boolean } | null>(null);
  const bannerTimers = useRef<number[]>([]);
  const setBanner = useCallback((text: string | null) => {
    bannerTimers.current.forEach(clearTimeout);
    bannerTimers.current = [];
    setBannerState(text ? { text, leaving: false } : null);
    if (text) {
      bannerTimers.current.push(
        window.setTimeout(() => setBannerState((b) => (b ? { ...b, leaving: true } : b)), BANNER_MS),
        window.setTimeout(() => setBannerState(null), BANNER_MS + 400),
      );
    }
  }, []);
  const pipRef = useRef<PipHandle>(null);

  const updateProgress = useCallback((topicId: string, fn: (p: TopicProgress) => TopicProgress) => {
    setSave((s) => {
      const e = s.topics[topicId];
      return e ? { ...s, topics: { ...s.topics, [topicId]: { ...e, progress: fn(e.progress) } } } : s;
    });
  }, []);

  /** Stage went up: play the evolve moment, then show the banner. */
  const evolveTo = useCallback(
    async (topicId: string, next: GrowthStage) => {
      const done = pipRef.current?.evolve(next);
      updateProgress(topicId, (p) => ({ ...p, stage: next }));
      await done;
      setBanner(grewInto(next));
    },
    [updateProgress, setBanner],
  );

  // ---------- Growth preview (test mode) ----------
  // Shows every stage and the evolve animation without touching the saved progress.
  const [preview, setPreview] = useState<{ stage: GrowthStage; playing: boolean } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewRun = useRef(0); // bumping it cancels a running "Play all"

  const previewStageRef = useRef<GrowthStage>(1);
  const previewStep = useCallback(async (next: GrowthStage) => {
    const forward = next > previewStageRef.current;
    previewStageRef.current = next;
    setBanner(null);
    setPreviewBusy(true);
    const done = pipRef.current?.evolve(next);
    setPreview((p) => (p ? { ...p, stage: next } : p));
    await done;
    setPreviewBusy(false);
    if (forward) setBanner(grewInto(next));
  }, [setBanner]);

  const previewPlay = useCallback(
    async (from: GrowthStage) => {
      const run = ++previewRun.current;
      const live = () => run === previewRun.current;
      setBanner(null);
      previewStageRef.current = from;
      setPreview({ stage: from, playing: true });
      await sleep(3000); // let the starting stage load and be seen
      for (let s = from; s < MAX_STAGE; s++) {
        if (!live()) return;
        await previewStep((s + 1) as GrowthStage);
        await sleep(2600);
      }
      if (live()) setPreview((p) => (p ? { ...p, playing: false } : p));
    },
    [previewStep],
  );

  const previewPause = () => {
    previewRun.current++;
    setPreview((p) => (p ? { ...p, playing: false } : p));
  };

  const previewExit = useCallback(() => {
    previewRun.current++;
    setPreview(null);
    setBanner(null);
  }, [setBanner]);

  // ---------- Hands ----------
  /** Show the pre-written next hand if there is one, otherwise write one now. */
  const dealFrom = useCallback(
    async (t: Topic, p: TopicProgress) => {
      const saved = p.nextHand?.length ? p.nextHand : null;
      if (saved) updateProgress(t.id, (x) => ({ ...x, nextHand: null }));
      if (saved && !handIsStale(saved, t, p)) {
        setHand(saved);
        return;
      }
      setHand(null);
      const cards = await buildHand(t, p);
      if (saveRef.current.activeTopicId === t.id) setHand(cards);
    },
    [updateProgress],
  );

  /**
   * Write the next hand in the background while the student is chatting. Runs when a card
   * is picked and again when it ends (so the hand reflects that outcome); a token makes
   * sure an older, slower request never overwrites a newer one.
   */
  const handToken = useRef(0);
  const prewriteNextHand = useCallback(
    (t: Topic, inPlay: Card | null, p?: TopicProgress) => {
      const base = p ?? saveRef.current.topics[t.id]?.progress;
      if (!base) return;
      const token = ++handToken.current;
      buildHand(t, base, inPlay).then((cards) => {
        if (token === handToken.current) updateProgress(t.id, (x) => ({ ...x, nextHand: cards }));
      });
    },
    [updateProgress],
  );

  // ---------- Outcomes ----------
  const recordOutcome = useCallback(
    (outcome: CardOutcome, prewrite = true): TopicProgress | null => {
      const id = saveRef.current.activeTopicId;
      const e = id ? saveRef.current.topics[id] : undefined;
      if (!id || !e) return null;
      const updated = applyOutcome(e.progress, e.topic, outcome);
      const stage = stageFor(updated, e.topic);
      updateProgress(id, () => ({ ...updated, stage: e.progress.stage, nextHand: null }));
      if (stage > e.progress.stage) evolveTo(id, stage);
      if (prewrite) prewriteNextHand(e.topic, null, updated); // rewrite with this outcome included
      return { ...updated, stage, nextHand: null };
    },
    [updateProgress, evolveTo, prewriteNextHand],
  );

  const chat = useChat({
    topic,
    onThinking: useCallback(() => pipRef.current?.play('think'), []),
    onReply: useCallback(() => pipRef.current?.play('hop', 'idle'), []),
    onScored: useCallback(
      (depth: DepthScore) => {
        // Growth is checked after every scored answer (e.g. Hatchling on the first strong explanation).
        const id = saveRef.current.activeTopicId;
        const e = id ? saveRef.current.topics[id] : undefined;
        if (!id || !e) return;
        const stage = stageFor(e.progress, e.topic, depth);
        if (stage > e.progress.stage) evolveTo(id, stage);
      },
      [evolveTo],
    ),
    onEnded: useCallback((o: CardOutcome) => void recordOutcome(o), [recordOutcome]),
  });

  // Entering a topic (first load, switch, or newly created): fresh hand, pick phase.
  const topicId = topic?.id;
  useEffect(() => {
    const e = topicId ? saveRef.current.topics[topicId] : undefined;
    if (!e) return;
    chat.finish();
    previewExit();
    setPhase('pick');
    setCardsOpen(true);
    dealFrom(e.topic, e.progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  const pickCard = (card: Card) => {
    if (!topic) return;
    const concept = topic.concepts.find((c) => c.id === card.conceptId);
    if (!concept) return;
    pipRef.current?.play('hop', 'idle');
    // A wrong belief from an earlier card on this idea carries over until the student fixes it.
    const open = saveRef.current.topics[topic.id]?.progress.memory[concept.id]?.history.at(-1)?.misconception ?? null;
    chat.start(card, concept, open);
    setPhase('chat');
    prewriteNextHand(topic, card);
  };

  const drawNewCards = () => {
    if (!topic) return;
    const outcome = chat.finish();
    const p = (outcome && recordOutcome(outcome, false)) || saveRef.current.topics[topic.id].progress;
    pipRef.current?.play('idle');
    setPhase('pick');
    setCardsOpen(true);
    if (p.nextHand?.length) dealFrom(topic, p);
    else {
      // No pre-written hand yet: wait for the one in flight (or write one) while "Shuffling…".
      setHand(null);
      const token = ++handToken.current;
      buildHand(topic, p).then((cards) => {
        if (token === handToken.current && saveRef.current.activeTopicId === topic.id) setHand(cards);
      });
    }
  };

  const createTopic = (t: Topic) => {
    setSave((s) => ({ ...s, activeTopicId: t.id, topics: { ...s.topics, [t.id]: { topic: t, progress: newProgress(t) } } }));
    setSessionTopics((ids) => (ids.includes(t.id) ? ids : [...ids, t.id]));
    setPickerOpen(false);
  };

  /** The cards list was saved: keep progress, and deal from the edited cards from now on. */
  const saveEditedCards = (t: Topic) => {
    const e = saveRef.current.topics[t.id];
    if (!e) return;
    const progress = { ...e.progress, nextHand: null }; // a pre-written hand may hold old cards
    setSave((s) => ({ ...s, topics: { ...s.topics, [t.id]: { topic: t, progress } } }));
    setCardsListOpen(false);
    if (phase === 'pick') {
      setCardsOpen(true);
      dealFrom(t, progress);
    }
  };

  const topicsMenu = Object.values(save.topics)
    .filter(({ topic: t }) => sessionTopics.includes(t.id) || t.id === save.activeTopicId)
    .sort((a, b) => a.topic.createdAt - b.topic.createdAt)
    .map(({ topic: t }) => ({ id: t.id, title: t.title, fromNotes: !!(t.sourceText || t.sourceFileName) }));

  const header = (
    <Header
      currentTitle={pickerOpen ? (draftTitle ?? 'New topic') : (topic?.title ?? 'Choose a topic')}
      topics={topicsMenu}
      activeTopicId={pickerOpen ? null : save.activeTopicId}
      onSelectTopic={(id) => {
        setPickerOpen(false);
        setStatsOpen(false);
        setCardsListOpen(false);
        setSave((s) => ({ ...s, activeTopicId: id }));
      }}
      onNewTopic={() => {
        setStatsOpen(false);
        setCardsListOpen(false);
        setPickerOpen(true);
      }}
      onHome={() => {
        if (preview) previewExit();
        setStatsOpen(false);
        setCardsListOpen(false);
        setPickerOpen(true);
      }}
      onPreview={topic && !pickerOpen && !statsOpen && !cardsListOpen ? () => (preview ? previewExit() : previewPlay(1)) : undefined}
      previewing={!!preview}
      onStats={
        topic && !pickerOpen
          ? () => {
              if (preview) previewExit();
              setCardsListOpen(false);
              setStatsOpen((o) => !o);
            }
          : undefined
      }
      statsOpen={statsOpen}
      onCards={
        topic && !pickerOpen
          ? () => {
              if (preview) previewExit();
              setStatsOpen(false);
              setCardsListOpen((o) => !o);
            }
          : undefined
      }
      cardsOpen={cardsListOpen}
    />
  );

  if (!topic || !progress || pickerOpen) {
    return (
      <div className="app app--meadow">
        <div className="page-meadow" aria-hidden="true">
          <Backdrop followPointer={false} />
        </div>
        {header}
        <TopicPicker onCreated={createTopic} onDraftTitle={setDraftTitle} />
      </div>
    );
  }

  const now = gameNow(progress);
  const shownStage = preview?.stage ?? progress.stage;
  // The chat is spoken in the meadow: Rosy's latest line beside her, the student's opposite.
  const lastSaid = (role: 'pip' | 'student') => [...chat.messages].reverse().find((m) => m.role === role)?.text ?? '';
  if (cardsListOpen) {
    return (
      <div className="app app--meadow">
        <div className="page-meadow" aria-hidden="true">
          <Backdrop followPointer={false} />
        </div>
        {header}
        <div className="picker">
          <ConceptReview
            mode="edit"
            draft={topic}
            sourceLabel={topic.sourceFileName ?? (topic.sample ? 'the sample notes' : 'your notes')}
            onBack={() => setCardsListOpen(false)}
            onStart={saveEditedCards}
          />
        </div>
      </div>
    );
  }
  if (statsOpen) {
    return (
      <div className="app">
        {header}
        <StatsPage topic={topic} progress={progress} now={now} pip={<Pip stage={progress.stage} />} />
      </div>
    );
  }

  const outcomes = topic.concepts.flatMap((c) => progress.memory[c.id]?.history ?? []).sort((a, b) => a.at - b.at);

  return (
    <div className="app">
      {header}
      <World
        meter={<EvolutionMeter stage={shownStage} />}
        banner={banner}
        chat={!preview && phase === 'chat'}
        pip={<Pip ref={pipRef} stage={shownStage} />}
        stage={shownStage}
        stats={<Sidebar topic={topic} progress={progress} now={now} live={preview ? null : chat.live} />}
        speech={
          preview ? null : phase === 'chat' ? (
            <SpeechBox text={lastSaid('pip')} thinking={chat.thinking} />
          ) : (
            <SpeechBox text={hand ? "Pick a card! Whatever you draw, that's what you'll teach me." : 'Shuffle, shuffle… get ready to pick!'} />
          )
        }
        reply={!preview && phase === 'chat' && lastSaid('student') ? <ReplyBubble text={lastSaid('student')} /> : null}
        dock={
          preview ? (
            <GrowthPreview
              stage={preview.stage}
              playing={preview.playing}
              busy={previewBusy}
              onJump={previewStep}
              onPlay={() => previewPlay(preview.stage >= MAX_STAGE ? 1 : preview.stage)}
              onPause={previewPause}
              onExit={previewExit}
            />
          ) : phase === 'chat' && chat.card ? (
            <section className="panel chat-window" aria-label="Teaching chat">
              <ChatPanel card={chat.card} covered={chat.covered} />
              <ChatInput
                disabled={chat.thinking}
                ended={chat.ended}
                hasSpoken={chat.hasSpoken}
                onSend={chat.send}
                onDone={chat.wrapUp}
                onDraw={drawNewCards}
              />
            </section>
          ) : cardsOpen ? null : (
            <CardPopupReopen ready={!!hand} onOpen={() => setCardsOpen(true)} />
          )
        }
      />
      {!preview && phase === 'pick' && cardsOpen && (
        <CardPopup
          cards={hand}
          onPick={pickCard}
          onClose={() => setCardsOpen(false)}
          ideaName={(id) => topic?.concepts.find((c) => c.id === id)?.name}
        />
      )}

      <DebugPanel>
        <DebugSection title={`Growth stage (now ${progress.stage}: ${STAGE_NAMES[progress.stage - 1]})`}>
          {STAGE_NAMES.map((name, i) => (
            <button
              key={name}
              aria-pressed={progress.stage === i + 1}
              onClick={() => updateProgress(topic.id, (p) => ({ ...p, stage: (i + 1) as GrowthStage }))}
            >
              {i + 1} {name}
            </button>
          ))}
        </DebugSection>
        <DebugSection title="Evolve">
          <button
            disabled={progress.stage >= MAX_STAGE}
            onClick={() => evolveTo(topic.id, (progress.stage + 1) as GrowthStage)}
          >
            Evolve to next stage
          </button>
          <button onClick={() => updateProgress(topic.id, () => newProgress(topic))}>Reset this topic</button>
        </DebugSection>
        <DebugSection title="Rosy animation">
          {(['idle', 'hop', 'think'] as const).map((a) => (
            <button key={a} onClick={() => pipRef.current?.play(a)}>
              {a}
            </button>
          ))}
        </DebugSection>
        <DebugSection title="Current hand">
          {(hand ?? []).map((c) => (
            <div key={c.id}>
              {c.source} · {LEVEL_META[c.level].name} · {c.conceptId} · {c.reason}
            </div>
          ))}
        </DebugSection>
        <DebugSection title={`Card outcomes (${outcomes.length})`}>
          {outcomes.length === 0 && <span>none yet</span>}
          {outcomes.map((o, i) => (
            <div key={i}>
              {LEVEL_META[o.level].name} · {o.conceptId} · depth {o.depth_score} · {o.keyPointsCovered}/{o.keyPointsTotal} points
              {o.missingKeyPoints.length ? ` · missing: ${o.missingKeyPoints.map((k) => k.label).join('; ')}` : ''}
              {o.misconception ? ` · misconception: ${o.misconception}` : ''}
            </div>
          ))}
        </DebugSection>
      </DebugPanel>
    </div>
  );
}
