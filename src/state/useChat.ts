// One card's teaching conversation with Rosy, an open discussion the student ends:
//   student message → /api/teach/evaluate (hidden grading)
//                   → nextMove() (code decides what Rosy does)
//                   → /api/teach/reply (Rosy phrases that move)
//   "I'm done teaching" → Rosy's closing line → outcome recorded
import { useCallback, useRef, useState } from 'react';
import type { Card, CardOutcome, ChatMessage, Concept, DepthScore, Topic } from '../../shared/types';
import { evaluate, reply } from '../api/client';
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

  const conv = useRef<ConversationState>(initialConversation());
  const best = useRef<DepthScore>(0);
  const misconception = useRef<string | null>(null);
  const spoke = useRef(false); // did the student say anything?
  const recorded = useRef(false);
  const session = useRef(0); // bumps on start/finish so late replies from an old card are dropped

  const start = useCallback((c: Card, con: Concept) => {
    session.current += 1;
    setCard(c);
    setConcept(con);
    setMessages([{ role: 'pip', text: c.pipOpening }]);
    setCovered([]);
    setThinking(false);
    setEnded(null);
    conv.current = initialConversation(seedFrom(c.id));
    best.current = 0;
    misconception.current = null;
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
      });
      if (session.current !== mySession) return;
      // Covered is cumulative: never lose a point the student already explained.
      const allCovered = card.keyPoints.map((k) => k.id).filter((id) => covered.includes(id) || ev.covered.includes(id));
      setCovered(allCovered);
      if (ev.depth_score > best.current) best.current = ev.depth_score;
      if (ev.misconception) misconception.current = ev.misconception;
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
      });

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
    });
    if (session.current !== mySession) return;
    setMessages((m) => [...m, { role: 'pip', text: pipText }]);
    setThinking(false);
    onReply();
    setEnded(move.kind === 'close' ? 'taught-back' : 'wrapped');
    recorded.current = true;
    onEnded(outcomeOf(card, covered));
  }, [card, concept, thinking, ended, covered, messages, onThinking, onReply, onEnded, outcomeOf]);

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

  return { card, messages, covered, thinking, ended, hasSpoken, start, send, wrapUp, finish };
}
