// Progress saved to localStorage, one entry per topic (each topic has its own Rosy).
import type { SaveFile, Topic, TopicProgress } from '../../shared/types';
import { newConceptMemory } from '../learning/levels';

const KEY = 'cognate.save.v1';

export const emptySave = (): SaveFile => ({ version: 1, activeTopicId: null, topics: {} });

export function loadSave(): SaveFile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptySave();
    const data = JSON.parse(raw) as SaveFile;
    return data?.version === 1 && data.topics ? data : emptySave();
  } catch {
    return emptySave();
  }
}

export function writeSave(save: SaveFile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch (err) {
    console.warn('Could not save progress', err); // e.g. storage full
  }
}

export function newProgress(topic: Topic): TopicProgress {
  return {
    stage: 1,
    memory: Object.fromEntries(topic.concepts.map((c) => [c.id, newConceptMemory()])),
    nextHand: null,
    clockOffsetDays: 0,
  };
}

export function makeTopicId(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'topic';
  return `${slug}-${Date.now().toString(36)}`;
}
