// Mock LLM: rough heuristic grading + template Rosy lines, so the UI works with no API key.
// This is NOT how real grading works (see prompts.ts); it only exercises the loop.
import type { DepthScore, EvaluateRequest, Evaluation } from './types';

const STOP = new Set(
  'the a an and or of to in is are it that this for on with as be by you your they their its was were can if at from her his she he them what more less than then just like into out about'.split(' '),
);
const words = (s: string) => s.toLowerCase().match(/[a-z']+/g) ?? [];
/** Content words, crudely stemmed so "retrieving" ~ "retrieval", "quizzes" ~ "quizzing". */
const stems = (s: string) => new Set(words(s).filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.slice(0, 5)));
const OFF_TOPIC = /\b(pizza|minecraft|fortnite|joke|lol|whatever|idk|bored|football|tiktok)\b/i;

export function mockEvaluate(req: EvaluateRequest): Evaluation {
  const studentText = [...req.history.filter((m) => m.role === 'student').map((m) => m.text), req.studentMessage].join(' ');
  const said = stems(studentText);
  const latest = stems(req.studentMessage);

  // A key point counts when the student used ≥ 2 of its detail's content words (cumulative).
  const covered = req.card.keyPoints
    .filter((k) => [...stems(k.detail)].filter((w) => said.has(w)).length >= 2)
    .map((k) => k.id);

  const topicWords = stems([req.card.anchor, req.card.prompt, req.concept.summary, ...req.card.keyPoints.map((k) => k.detail)].join(' '));
  const overlap = [...latest].filter((w) => topicWords.has(w)).length;
  const offTopic = OFF_TOPIC.test(req.studentMessage) && overlap === 0;

  // A correction word: "not", "isn't", "actually"… (a sentence that negates a wrong belief
  // shares its words, so it mustn't count as stating it).
  const correcting = /\b(not|no|isn't|aren't|doesn't|don't|wrong|actually|mistake|only)\b|n't\b/i.test(req.studentMessage);

  // Misconception: the student echoes one of the concept's listed misconceptions (without negating it).
  const misconception = correcting
    ? null
    : (req.concept.misconceptions.find((m) => [...stems(m)].filter((w) => latest.has(w)).length >= 3) ?? null);

  // Fixed: the student talks about the open wrong belief again, with a correction word.
  const open = req.openMisconception;
  const misconception_fixed = !!open && correcting && [...stems(open)].filter((w) => latest.has(w)).length >= 2;

  const frac = covered.length / req.card.keyPoints.length;
  const depth = (frac >= 1 ? 3 : frac >= 0.6 ? 2 : covered.length > 0 || words(studentText).length > 8 ? 1 : 0) as DepthScore;
  const firstMissing = req.card.keyPoints.find((k) => !covered.includes(k.id));
  return {
    covered,
    misconception: offTopic ? null : misconception,
    misconception_fixed: !offTopic && misconception_fixed,
    offTopic,
    depth_score: depth,
    missing_note: firstMissing ? `hasn't covered: ${firstMissing.label}` : null,
  };
}
