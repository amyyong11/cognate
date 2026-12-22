import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, CardOutcome, DepthScore, GrowthStage, SaveFile, Topic, TopicProgress } from '../shared/types';
import { Header } from './components/Header';
import { Sidebar, type ConceptRowData } from './components/Sidebar';
import { Scene, SpeechBox } from './components/Scene';
import { CardGrid } from './components/CardGrid';
import { ChatInput, ChatPanel } from './components/Chat';
import { TopicPicker } from './components/TopicPicker';
import { DebugPanel, DebugSection } from './components/DebugPanel';
import { Pip, type PipHandle } from './pip/Pip';
import { LEVEL_META, MAX_STAGE, STAGE_NAMES } from './learning/config';
import { applyOutcome, levelFill, newConceptMemory, stageFor } from './learning/levels';
import { buildHand } from './learning/hand';
import { loadSave, newProgress, writeSave } from './state/store';
import { useChat } from './state/useChat';

type Phase = 'pick' | 'chat';

export default function App() {
  const [save, setSave] = useState<SaveFile>(loadSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => writeSave(save), [save]);

  const entry = save.activeTopicId ? save.topics[save.activeTopicId] : undefined;
  const topic = entry?.topic ?? null;
  const progress = entry?.progress ?? null;
  const [pickerOpen, setPickerOpen] = useState(false);

  const [phase, setPhase] = useState<Phase>('pick');
  const [hand, setHand] = useState<Card[] | null>(null); // null = still being written ("Shuffling…")
  const [banner, setBanner] = useState<string | null>(null);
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
      const name = STAGE_NAMES[next - 1];
      setBanner(`Pip grew into ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}!`);
      setTimeout(() => setBanner(null), 3500);
    },
    [updateProgress],
  );

  // ---------- Hands ----------
  /** Show the pre-written next hand if there is one, otherwise write one now. */
  const dealFrom = useCallback(
    async (t: Topic, p: TopicProgress) => {
      if (p.nextHand?.length) {
        setHand(p.nextHand);
        updateProgress(t.id, (x) => ({ ...x, nextHand: null }));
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
    setPhase('pick');
    dealFrom(e.topic, e.progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  const pickCard = (card: Card) => {
    if (!topic) return;
    const concept = topic.concepts.find((c) => c.id === card.conceptId);
    if (!concept) return;
    pipRef.current?.play('hop', 'idle');
    chat.start(card, concept);
    setPhase('chat');
    prewriteNextHand(topic, card);
  };

  const drawNewCards = () => {
    if (!topic) return;
    const outcome = chat.finish();
    const p = (outcome && recordOutcome(outcome, false)) || saveRef.current.topics[topic.id].progress;
    pipRef.current?.play('idle');
    setPhase('pick');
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
    setPickerOpen(false);
  };

  const topicsMenu = Object.values(save.topics)
    .sort((a, b) => a.topic.createdAt - b.topic.createdAt)
    .map(({ topic: t }) => ({ id: t.id, title: t.title, fromNotes: !!t.sourceText }));

  const header = (
    <Header
      currentTitle={topic?.title ?? 'Choose a topic'}
      topics={topicsMenu}
      activeTopicId={save.activeTopicId}
      onSelectTopic={(id) => {
        setPickerOpen(false);
        setSave((s) => ({ ...s, activeTopicId: id }));
      }}
      onNewTopic={() => setPickerOpen(true)}
      onSettings={() => {}}
    />
  );

  if (!topic || !progress || pickerOpen) {
    return (
      <div className="app">
        {header}
        <TopicPicker onCreated={createTopic} onCancel={topic ? () => setPickerOpen(false) : undefined} />
      </div>
    );
  }

  const rows: ConceptRowData[] = topic.concepts.map((concept) => {
    const m = progress.memory[concept.id] ?? newConceptMemory();
    return { concept, level: m.level, fill: levelFill(m), dueForReview: false };
  });
  const outcomes = topic.concepts.flatMap((c) => progress.memory[c.id]?.history ?? []).sort((a, b) => a.at - b.at);

  return (
    <div className="app">
      {header}
      <div className="layout">
        <Sidebar rows={rows} />
        <main className="main">
          <Scene
            stage={progress.stage}
            banner={banner}
            chat={phase === 'chat'}
            pip={<Pip ref={pipRef} stage={progress.stage} />}
            side={
              phase === 'chat' && chat.card ? (
                <ChatPanel card={chat.card} messages={chat.messages} thinking={chat.thinking} covered={chat.covered} />
              ) : (
                <SpeechBox
                  text={hand ? "Pick a card! Whatever you draw, that's what you'll teach me." : 'Shuffle, shuffle… get ready to pick!'}
                />
              )
            }
          />
          {phase === 'pick' ? (
            <CardGrid cards={hand} heading={hand ? 'Pick a card' : 'Shuffling…'} locked={!hand} onPick={pickCard} />
          ) : (
            <ChatInput disabled={chat.thinking} ended={chat.ended} onSend={chat.send} onDraw={drawNewCards} />
          )}
        </main>
      </div>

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
        <DebugSection title="Pip animation">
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
