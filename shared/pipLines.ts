// Template Rosy lines for each move. Used in mock mode and whenever the reply model fails.
// Each has exactly one question and never gives an answer away.
import type { ReplyRequest } from './types';

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Kai's shop app is slow…" → "Kai": first capitalised word that looks like a name, else "that". */
const NOT_NAMES = new Set(
  'The A An In On When Your You My Two Three Four Five Each Every This That Some After Before If Mr Ms Mrs Dr'.split(' '),
);
function anchorName(anchor: string): string {
  for (const m of anchor.matchAll(/\b([A-Z][a-z]+)\b/g)) if (!NOT_NAMES.has(m[1])) return m[1];
  return 'that';
}

export function templatePipLine(req: Pick<ReplyRequest, 'move' | 'card' | 'targetKeyPoint' | 'coveredLabels' | 'missingLabels'>): string {
  // Recall cards have no scenario, so there's no one to name.
  const who = req.card.level === 'recall' ? 'that' : anchorName(req.card.anchor);
  const target = req.targetKeyPoint ? lc(req.targetKeyPoint.label) : 'that part';
  const m = req.move;
  switch (m.kind) {
    case 'steer':
      return `Ooh, fun! But I keep thinking about ${who === 'that' ? 'our question' : who}. What about ${target}?`;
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
    case 'discuss':
      return req.missingLabels.length
        ? `Ooh, I like talking about this with you! I keep wondering about ${lc(req.missingLabels[0])}. What do you think?`
        : "That's so interesting! What else should I know about it?";
    case 'wrap':
      return req.missingLabels.length
        ? `I learned so much from you! I still wonder about ${lc(req.missingLabels[0])}. Maybe next time?`
        : 'I learned so much from you! Can we do this again sometime?';
    case 'close':
      return 'Yay, I think I really get it now. Thank you for teaching me!';
  }
  return `Can you tell me more about ${target}?`;
}
