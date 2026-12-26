// One card's teaching conversation with Rosy, an open discussion the student ends:
//   student message → /api/teach/evaluate (hidden grading)
//                   → nextMove() (code decides what Rosy does)
//                   → /api/teach/reply (Rosy phrases that move)
//   "I'm done teaching" → Rosy's closing line → outcome recorded
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Card, CardOutcome, ChatMessage, Concept, DepthScore, Topic } from '../../shared/types';
import { evaluate, isSampleTopic, reply } from '../api/client';
import { closingMove, initialConversation, nextMove, seedFrom, type ConversationState } from '../learning/conversation';

export type ChatEnd = 'taught-back' | 'wrapped' | null;

export function useChat({
  topic,
  onThinking,
  onReply,
  onScored,
  onEnded,
}: {
  topic: Topic | null;
  onThinking: () => void;
  onReply: () => void;
  /** After every evaluation (for growth-stage checks). */
  onScored: (depth: DepthScore) => void;
  /** The student finished the card ("I'm done teaching"). */
  onEnded: (outcome: CardOutcome) => void;
}) {
  const [card, setCard] = useState<Card | null>(null);
  const [concept, setConcept] = useState<Concept | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [covered, setCovered] = useState<string[]>([]);
  const [thinking, setThinking] = useState(false);
  const [ended, setEnded] = useState<ChatEnd>(null);
  const [hasSpoken, setHasSpoken] = useState(false);
  // Mirrors of the refs below, so the sidebar can show the card in progress as it changes.
  const [liveScore, setLiveScore] = useState<DepthScore>(0);
  const [liveMisconception, setLiveMisconception] = useState<string | null>(null);

  const conv = useRef<ConversationState>(initialConversation());
  const best = useRef<DepthScore>(0);
  const misconception = useRef<string | null>(null);
  const spoke = useRef(false); // did the student say anything?
  const recorded = useRef(false);
  const session = useRef(0); // bumps on start/finish so late replies from an old card are dropped

  /**
   * `openMisconception`: a wrong belief Rosy picked up about this idea on an earlier card and
   * still holds. It stays on her record until the student corrects it, not just until the next card.
   */
  const start = useCallback((c: Card, con: Concept, openMisconception: string | null = null) => {
    session.current += 1;
    setCard(c);
    setConcept(con);
    setMessages([{ role: 'pip', text: c.prompt }]); // Rosy asks the card's question herself
    setCovered([]);
    setThinking(false);
    setEnded(null);
    conv.current = initialConversation(seedFrom(c.id), c.level);
    best.current = 0;
    misconception.current = openMisconception;
    setLiveScore(0);
    setLiveMisconception(openMisconception);
    spoke.current = false;
    setHasSpoken(false);
    recorded.current = false;
  }, []);

  const outcomeOf = useCallback(
    (c: Card, coveredIds: string[]): CardOutcome => {
      const missing = c.keyPoints.filter((k) => !coveredIds.includes(k.id));
      return {
        cardId: c.id,
        conceptId: c.conceptId,
        level: c.level,
        kind: c.kind,
        prompt: c.prompt,
        depth_score: best.current,
        keyPointsCovered: c.keyPoints.length - missing.length,
        keyPointsTotal: c.keyPoints.length,
        missingKeyPoints: missing.map(({ label, detail }) => ({ label, detail })),
        misconception: misconception.current,
        at: Date.now(),
        card: c, // kept as a practice record if the student struggled with it
      };
    },
    [],
  );

  const send = useCallback(
    async (text: string) => {
      const msg = text.trim();
      if (!msg || !card || !concept || !topic || thinking || ended) return;
      const mySession = session.current;
      const history = messages;
      const withStudent: ChatMessage[] = [...history, { role: 'student', text: msg }];
      setMessages(withStudent);
      setThinking(true);
      onThinking();
      spoke.current = true;
      setHasSpoken(true);
      conv.current = { ...conv.current, studentTurns: conv.current.studentTurns + 1 };

      const ev = await evaluate({
        topic: { title: topic.title, level: topic.level },
        concept,
        card: { level: card.level, kind: card.kind, prompt: card.prompt, goal: card.goal, anchor: card.anchor, keyPoints: card.keyPoints },
        history,
        studentMessage: msg,
        openMisconception: misconception.current,
      }, isSampleTopic(topic));
      if (session.current !== mySession) return;
      // Covered is cumulative: never lose a point the student already explained.
      const allCovered = card.keyPoints.map((k) => k.id).filter((id) => covered.includes(id) || ev.covered.includes(id));
      setCovered(allCovered);
      if (ev.depth_score > best.current) best.current = ev.depth_score;
      // A new wrong belief replaces the old one; a correction clears it.
      if (ev.misconception) misconception.current = ev.misconception;
      else if (ev.misconception_fixed) misconception.current = null;
      setLiveScore(best.current);
      setLiveMisconception(misconception.current);
      onScored(ev.depth_score);

      const decision = nextMove({ ...ev, covered: allCovered }, conv.current, card.keyPoints);
      conv.current = decision.state;
      const label = (id: string) => card.keyPoints.find((k) => k.id === id)?.label ?? id;

      const pipText = await reply({
        move: decision.move,
        card: { level: card.level, prompt: card.prompt, anchor: card.anchor, conceptName: concept.name },
        targetKeyPoint: decision.target ? { id: decision.target.id, label: decision.target.label } : null,
        coveredLabels: allCovered.map(label),
        missingLabels: decision.missing.map((k) => k.label),
        recentMessages: withStudent.slice(-10),
      }, isSampleTopic(topic));

      if (session.current !== mySession) return;
      setMessages([...withStudent, { role: 'pip', text: pipText }]);
      setThinking(false);
      onReply();
    },
    [card, concept, topic, thinking, ended, messages, covered, onThinking, onReply, onScored, outcomeOf],
  );

  /**
   * The student ends the discussion: Rosy says what she learned (and what she still
   * wonders about), and the card's outcome is recorded.
   */
  const wrapUp = useCallback(async () => {
    if (!card || !concept || thinking || ended || !spoke.current) return;
    const mySession = session.current;
    const move = closingMove(card.keyPoints, covered);
    const label = (id: string) => card.keyPoints.find((k) => k.id === id)?.label ?? id;
    setThinking(true);
    onThinking();
    const pipText = await reply({
      move,
      card: { level: card.level, prompt: card.prompt, anchor: card.anchor, conceptName: concept.name },
      targetKeyPoint: null,
      coveredLabels: covered.map(label),
      missingLabels: card.keyPoints.filter((k) => !covered.includes(k.id)).map((k) => k.label),
      recentMessages: messages.slice(-10),
    }, !!topic && isSampleTopic(topic));
    if (session.current !== mySession) return;
    setMessages((m) => [...m, { role: 'pip', text: pipText }]);
    setThinking(false);
    onReply();
    setEnded(move.kind === 'close' ? 'taught-back' : 'wrapped');
    recorded.current = true;
    onEnded(outcomeOf(card, covered));
  }, [card, concept, topic, thinking, ended, covered, messages, onThinking, onReply, onEnded, outcomeOf]);

  /** Leave this card. Returns its outcome if it wasn't recorded yet and the student said something. */
  const finish = useCallback((): CardOutcome | null => {
    const outcome = card && spoke.current && !recorded.current ? outcomeOf(card, covered) : null;
    session.current += 1;
    setCard(null);
    setConcept(null);
    setMessages([]);
    setCovered([]);
    setEnded(null);
    setThinking(false);
    return outcome;
  }, [card, covered, outcomeOf]);

  /**
   * The card in progress as an outcome, as if the student ended it now (null until they speak,
   * and once it's recorded). The sidebar previews Rosy's understanding with it.
   */
  const live = useMemo(
    () => (card && hasSpoken && !ended ? outcomeOf(card, covered) : null),
    // liveScore / liveMisconception: outcomeOf reads them from refs, so they're listed to recompute
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card, hasSpoken, ended, covered, outcomeOf, liveScore, liveMisconception],
  );

  return { card, messages, covered, thinking, ended, hasSpoken, live, start, send, wrapUp, finish };
}
