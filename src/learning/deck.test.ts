import { describe, expect, it, vi } from 'vitest';
import type { HandRequest, Topic } from '../../shared/types';

const requests: HandRequest[] = [];
vi.mock('../api/client', () => ({
  isSampleTopic: () => false,
  writeHand: async (req: HandRequest) => {
    requests.push(req);
    return { cards: [] }; // the deck falls back to template cards
  },
}));

const { buildDeck, deckSize } = await import('./hand');

const concept = (id: string, points?: string[]) => ({
  id,
  name: id,
  summary: `${id} is a thing. It works for a reason.`,
  prerequisites: [],
  misconceptions: [],
  ...(points ? { points } : {}),
});

const topic: Topic = {
  id: 't',
  title: 'Intelligence',
  level: 'university',
  sourceFileName: 'notes.pdf',
  createdAt: 0,
  concepts: [
    concept('psychometric-views', ['Singular-component theory', 'Spearman\'s g and s', 'Thurstone\'s seven abilities', 'Factor analysis']),
    concept('iq-stability', ['IQ correlation from 8 to 18', 'Cumulative deficit hypothesis']),
    concept('infant-intelligence'),
  ],
};

describe('deck from notes', () => {
  it('writes one recall card per point, then one card per other level', () => {
    // (4 + 3) + (2 + 3) + (1 + 3)
    expect(deckSize(topic)).toBe(16);
  });

  it('asks each point once, one request per idea', async () => {
    requests.length = 0;
    const cards = await buildDeck(topic);
    expect(cards).toHaveLength(16);
    expect(requests.map((r) => new Set(r.slots.map((s) => s.conceptId)).size)).toEqual([1, 1, 1]);
    const focuses = requests[0].slots.filter((s) => s.level === 'recall').map((s) => s.focus);
    expect(focuses).toEqual(topic.concepts[0].points);
    expect(cards[1].prompt).toContain("Spearman's g and s");
  });
});
