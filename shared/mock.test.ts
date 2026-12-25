import { describe, expect, it } from 'vitest';
import { mockEvaluate } from './mock';
import type { EvaluateRequest } from './types';

const req = (studentMessage: string, openMisconception: string | null = null): EvaluateRequest => ({
  topic: { title: 'Algorithms', level: 'university' },
  concept: {
    id: 'binary-search',
    name: 'Binary search',
    summary: 'Halves a sorted list each step.',
    prerequisites: [],
    misconceptions: ['Binary search works on unsorted lists too'],
  },
  card: { level: 'recall', kind: 'learn', prompt: 'What is it?', goal: '', anchor: '', keyPoints: [{ id: 'kp1', label: 'what it needs', detail: 'the list must be sorted first' }] },
  history: [],
  studentMessage,
  openMisconception,
});

describe('offline grader: mistakes', () => {
  it('flags a known misconception', () => {
    expect(mockEvaluate(req('Binary search works on unsorted lists too, any list really.')).misconception).toBe(
      'Binary search works on unsorted lists too',
    );
  });
  it('clears it once the student takes it back', () => {
    const ev = mockEvaluate(req("Actually no, binary search doesn't work on unsorted lists. They must be sorted.", 'Binary search works on unsorted lists too'));
    expect(ev.misconception).toBeNull();
    expect(ev.misconception_fixed).toBe(true);
  });
  it('does not clear it without a correction', () => {
    expect(mockEvaluate(req('It halves the list each time.', 'Binary search works on unsorted lists too')).misconception_fixed).toBe(false);
  });
});
