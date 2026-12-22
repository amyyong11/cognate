// Template Pip lines for each move. Used in mock mode and whenever the reply model fails.
// Each has exactly one question and never gives an answer away.
import type { ReplyRequest } from './types';

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Maya reread her notes…" → "Maya" (first capitalised word), else "that". */
function anchorName(anchor: string): string {
  const m = anchor.match(/\b([A-Z][a-z]+)\b/);
  return m && !['The', 'A', 'An', 'In', 'On', 'When', 'Your', 'You', 'My'].includes(m[1]) ? m[1] : 'that';
}

export function templatePipLine(req: Pick<ReplyRequest, 'move' | 'card' | 'targetKeyPoint' | 'coveredLabels' | 'missingLabels'>): string {
  const who = anchorName(req.card.anchor);
  const target = req.targetKeyPoint ? lc(req.targetKeyPoint.label) : 'that part';
  const m = req.move;
  switch (m.kind) {
    case 'steer':
      return `Ooh, fun! But I keep thinking about ${who === 'that' ? 'our example' : who}. What about ${target}?`;
    case 'echo':
      return `Oh! So because ${lc(m.misconception)}, that's what happened with ${who === 'that' ? 'it' : who}?`;
    case 'probe':
      switch (m.probeType) {
        case 'example':
          return `Can you show me with ${who === 'that' ? 'our example' : who}: ${target}?`;
        case 'predict':
          return `Hmm, so what would happen next with ${who === 'that' ? 'our example' : who}, thinking about ${target}?`;
        case 'contrast':
          return `I'm still wondering about ${target}. Is it more like one thing, or the opposite?`;
        case 'define':
          return `Wait, what do you mean by that, for ${target}?`;
        case 'whyHow':
          return `But how does that work, for ${target}?`;
      }
      break;
    case 'teachBack':
      return `Let me try! So it's about ${req.coveredLabels.map(lc).join(', and ')}. Did I get it right?`;
    case 'wrap':
      return req.missingLabels.length
        ? `I learned so much from you! I still wonder about ${lc(req.missingLabels[0])}. Maybe next time?`
        : 'I learned so much from you! Can we do this again sometime?';
    case 'close':
      return 'Yay, thank you for teaching me! Can we learn more another time?';
  }
  return `Can you tell me more about ${target}?`;
}
