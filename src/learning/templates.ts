// Fallback cards when the AI can't write one, so the game never stalls.
// Every template still has an anchor and key points.
import type { Card, Concept, KeyPoint, Slot } from '../../shared/types';

const firstSentence = (s: string) => s.split(/(?<=[.!?])\s+/)[0] ?? s;
const restOf = (s: string) => s.split(/(?<=[.!?])\s+/).slice(1).join(' ') || s;
const kps = (...pairs: [string, string][]): KeyPoint[] => pairs.map(([label, detail], i) => ({ id: `kp${i + 1}`, label, detail }));

export function templateCard(slot: Slot, concept: Concept, all: Concept[], id: string): Card {
  const name = slot.level === 'recall' && slot.focus ? slot.focus : concept.name;
  const lname = name.toLowerCase();
  const other = all.find((c) => concept.prerequisites.includes(c.id)) ?? all.find((c) => c.id !== concept.id) ?? concept;
  const base = { id, conceptId: concept.id, level: slot.level, kind: slot.kind, source: 'template' as const, reason: slot.reason };

  switch (slot.level) {
    case 'recall':
      return {
        ...base,
        prompt: `In your own words, what does "${name}" mean?`,
        goal: `State accurately what ${lname} is, with an example.`,
        anchor: `Rosy's friend Juniper keeps hearing the words "${name}" in class and has no idea what they mean.`,
        keyPoints: kps(['what it is', firstSentence(concept.summary)], ['an example of it', `A concrete, accurate everyday example of ${lname}.`]),
        pipOpening: `Juniper keeps hearing "${name}" in class and doesn't know what it means. What is it?`,
      };
    case 'explain':
      return {
        ...base,
        prompt: `What makes ${lname} happen?`,
        goal: `Explain the reason or mechanism behind ${lname}.`,
        anchor: `Juniper noticed ${lname} happening in real life and wants to understand what's going on behind it.`,
        keyPoints: kps(['what happens', firstSentence(concept.summary)], ['why or how it happens', restOf(concept.summary)]),
        pipOpening: `Juniper saw ${lname} happen and got really curious. How does it actually work?`,
      };
    case 'connect':
      return {
        ...base,
        prompt: `How are ${lname} and ${other.name.toLowerCase()} connected?`,
        goal: `Link ${lname} to ${other.name.toLowerCase()} and state the relationship.`,
        anchor: `Juniper made two flashcards, "${name}" and "${other.name}", and wonders if they belong together.`,
        keyPoints: kps(
          [`what ${lname} is`, firstSentence(concept.summary)],
          [`what ${other.name.toLowerCase()} is`, firstSentence(other.summary)],
          ['how one affects the other', `An accurate relationship between ${lname} and ${other.name.toLowerCase()}.`],
        ),
        pipOpening: `Juniper has two flashcards, "${name}" and "${other.name}". Do they have anything to do with each other?`,
      };
    case 'apply':
      return {
        ...base,
        prompt: `Juniper has a problem where ${lname} matters. What should she do?`,
        goal: `Use ${lname} to reason about a real situation and justify the advice.`,
        anchor: `Juniper is stuck on something this week where ${lname} really matters, and she asks for advice.`,
        keyPoints: kps(
          ['what is going on for Juniper', `Recognises how ${lname} applies: ${firstSentence(concept.summary)}`],
          ['what Juniper should do', `Gives advice that follows from ${lname}.`],
          ['why that would help', restOf(concept.summary)],
        ),
        pipOpening: `Juniper is stuck on something where ${lname} matters. What should she do?`,
      };
  }
}
