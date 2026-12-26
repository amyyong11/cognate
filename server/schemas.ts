// JSON schemas for Claude's structured outputs. Empty string / empty array mean "none".
const str = { type: 'string' };
const strArr = { type: 'array', items: str };
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

export const TOPIC_SCHEMA = obj({
  status: { type: 'string', enum: ['ok', 'too_broad', 'too_thin', 'declined'] },
  title: str,
  reason: str,
  suggestions: strArr,
  concepts: {
    type: 'array',
    items: obj({
      id: str,
      name: str,
      summary: str,
      prerequisites: strArr,
      misconceptions: strArr,
      sourceExcerpts: strArr,
      sourcePassages: strArr,
      sourceNote: str,
      points: strArr,
    }),
  },
});

export const EVALUATE_SCHEMA = obj({
  covered: strArr,
  misconception: { anyOf: [str, { type: 'null' }] },
  misconception_fixed: { type: 'boolean' },
  offTopic: { type: 'boolean' },
  depth_score: { type: 'integer', enum: [0, 1, 2, 3] },
  missing_note: { anyOf: [str, { type: 'null' }] },
});

export const REPLY_SCHEMA = obj({ pip_reply: str });

export const HAND_SCHEMA = obj({
  cards: {
    type: 'array',
    items: obj({
      slotIndex: { type: 'integer' },
      prompt: str,
      goal: str,
      anchor: str,
      keyPoints: { type: 'array', items: obj({ id: str, label: str, detail: str }) },
      pipOpening: str,
    }),
  },
});
