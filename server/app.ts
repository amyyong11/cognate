// Cognate API server. Holds the Anthropic key; the browser only ever talks to /api/*.
import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';
import express from 'express';
import bundled from '../src/content/algorithms.json' with { type: 'json' };
import type { Concept, HandCard, HandResponse, TopicResponse } from '../shared/types';
import { templatePipLine } from '../shared/pipLines.js';
import { callJSON, FAST_MODEL, MODEL } from './llm.js';
import { mockEvaluate } from '../shared/mock.js';
import {
  EVALUATE_SYSTEM,
  evaluateUserPrompt,
  HAND_SYSTEM,
  handUserPrompt,
  REPLY_SYSTEM,
  replyUserPrompt,
  TOPIC_SYSTEM,
  topicUserContent,
} from './prompts.js';
import { EVALUATE_SCHEMA, HAND_SCHEMA, REPLY_SCHEMA, TOPIC_SCHEMA } from './schemas.js';
import {
  FALLBACK_EVALUATION,
  parseEvaluateRequest,
  parseEvaluation,
  parseHandRequest,
  parseHandResponse,
  parseReply,
  parseReplyRequest,
  parseTopicRequest,
  parseTopicResponse,
} from './validate.js';

const app = express();
// Small bodies everywhere, except topic setup, which can carry an attached file
// (a 20 MB PDF is ~27 MB as base64).
const smallJson = express.json({ limit: '300kb' });
const topicJson = express.json({ limit: '30mb' });
app.use((req, res, next) => (req.path === '/api/topic' ? topicJson : smallJson)(req, res, next));

const MOCK = process.env.MOCK_LLM === '1' || !process.env.ANTHROPIC_API_KEY;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mock: MOCK });
});

// ---------- Topic setup ----------
/** The bundled example topic (instant, works offline). */
const isBundledTopic = (t?: string) => !!t && /^\s*algorithms?\s*$/i.test(t);

app.post('/api/topic', async (req, res) => {
  const body = parseTopicRequest(req.body);
  if (!body) {
    return res.status(400).json({
      error: 'Please type a topic, paste some notes (up to 30,000 characters) or attach a file (up to 20 MB).',
    });
  }

  // The bundled example topic is instant and works offline.
  if (isBundledTopic(body.topic) && !body.sourceText && !body.sourceFile && (MOCK || body.level === 'high')) {
    await sleep(600);
    const out: TopicResponse = { status: 'ok', title: bundled.title, concepts: bundled.concepts as Concept[] };
    return res.json(out);
  }
  if (MOCK) {
    return res.status(503).json({
      error: body.sourceFile || body.sourceText
        ? 'Reading notes and files needs the AI. Add ANTHROPIC_API_KEY to .env (and set MOCK_LLM=0), or try the sample notes.'
        : 'Mock mode only knows "Algorithms". Add ANTHROPIC_API_KEY to .env (and set MOCK_LLM=0) to teach Rosy anything.',
    });
  }
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const text = await callJSON({
        system: TOPIC_SYSTEM,
        user: topicUserContent(body),
        schema: TOPIC_SCHEMA,
        effort: 'medium',
        maxTokens: 48000, // up to 20 ideas, each with passages from the notes
      });
      const parsed = parseTopicResponse(text);
      if (parsed) return res.json(parsed);
    }
    return res.status(502).json({ error: "We couldn't make sense of that one. Try rephrasing the topic?" });
  } catch (err) {
    console.error('/api/topic failed', err);
    if (body.sourceFile && err instanceof Anthropic.BadRequestError) {
      // Usually the file itself: too many pages, too long, or a PDF the API can't open.
      return res.status(422).json({
        error: `We couldn't read ${body.sourceFile.name}. Try a shorter file (under about 100 pages) or paste the part you're studying.`,
      });
    }
    return res.status(502).json({ error: 'Something went wrong talking to the AI. Please try again.' });
  }
});

// ---------- Teaching: 1) hidden evaluation ----------
app.post('/api/teach/evaluate', async (req, res) => {
  const body = parseEvaluateRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Bad request' });
  try {
    if (MOCK) {
      await sleep(500 + Math.random() * 500);
      return res.json(mockEvaluate(body));
    }
    const text = await callJSON({
      system: EVALUATE_SYSTEM,
      user: evaluateUserPrompt(body),
      schema: EVALUATE_SCHEMA,
      effort: 'low',
      maxTokens: 4000,
    });
    const ev = parseEvaluation(text, body.card.keyPoints.map((k) => k.id));
    if (!ev) console.warn('/api/teach/evaluate: unparseable output, using fallback');
    return res.json(ev ?? FALLBACK_EVALUATION);
  } catch (err) {
    console.error('/api/teach/evaluate failed', err);
    return res.json(FALLBACK_EVALUATION);
  }
});

// ---------- Teaching: 2) Rosy phrases the move code chose ----------
app.post('/api/teach/reply', async (req, res) => {
  const body = parseReplyRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Bad request' });
  try {
    if (MOCK) {
      await sleep(250);
      return res.json({ pip_reply: templatePipLine(body) });
    }
    const text = await callJSON({
      model: FAST_MODEL,
      system: REPLY_SYSTEM,
      user: replyUserPrompt(body),
      schema: REPLY_SCHEMA,
      effort: 'low',
      maxTokens: 2000,
    });
    return res.json({ pip_reply: parseReply(text) ?? templatePipLine(body) });
  } catch (err) {
    console.error('/api/teach/reply failed', err);
    return res.json({ pip_reply: templatePipLine(body) });
  }
});

// ---------- Writing a hand of cards ----------
type BundledCard = (typeof bundled.cards)[number];

app.post('/api/hand', async (req, res) => {
  const body = parseHandRequest(req.body);
  if (!body) return res.status(400).json({ error: 'Bad request' });
  try {
    if (MOCK) {
      // Use bundled cards where one matches the slot; the client fills the rest from templates.
      await sleep(400);
      const used = new Set(body.learner.flatMap((l) => l.usedPrompts));
      const cards: HandResponse['cards'] = [];
      body.slots.forEach((s, slotIndex) => {
        const c = (bundled.cards as BundledCard[]).find(
          (b) => b.conceptId === s.conceptId && b.level === s.level && !used.has(b.prompt),
        );
        if (c) {
          used.add(c.prompt);
          const { prompt, goal, anchor, keyPoints, pipOpening } = c;
          cards.push({ slotIndex, prompt, goal, anchor, keyPoints, pipOpening } satisfies HandCard);
        }
      });
      return res.json({ cards } satisfies HandResponse);
    }
    const text = await callJSON({
      system: HAND_SYSTEM,
      user: handUserPrompt(body),
      schema: HAND_SCHEMA,
      effort: 'low',
      maxTokens: 8000,
    });
    return res.json(parseHandResponse(text, body.slots.length));
  } catch (err) {
    console.error('/api/hand failed', err);
    return res.json({ cards: [] } satisfies HandResponse); // client falls back to templates
  }
});

// Body-parser errors (too large, broken JSON) as friendly JSON instead of an HTML page.
app.use((err: { type?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === 'entity.too.large') {
    const error = req.path === '/api/topic' ? 'That file is too big. Please use one under 20 MB.' : 'Request too large';
    return res.status(413).json({ error });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
  return next(err);
});

/** What the server is using, for the startup log. */
export const modeLabel = MOCK ? 'MOCK LLM' : `${MODEL} + ${FAST_MODEL}`;

export default app;
