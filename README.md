# Cognate

Learn by teaching. Cognate turns your class notes into a deck of cards. For each card, you teach the idea to **Rosy**, a curious baby deer who knows nothing yet. Rosy asks questions, gets confused, repeats mistakes back to you until you fix them, and grows up as you teach her well.

It's built on the *protégé effect*: explaining something to someone else makes you understand it better yourself.

## How it works

1. **Add your notes.** Upload a PDF, Word file, text or Markdown file (up to 20 MB), or paste text. Cognate splits the notes into every topic they cover (up to 20). It then splits each topic into the points it names.
2. **Check your cards.** Each point gets a Recall card ("What is factor analysis?"). Each topic also gets an Explain, a Connect and an Apply card. You can edit, add, delete or search cards before you start, and later from **Cards list**.
3. **Teach Rosy.** Pick a card from your hand. Rosy asks the question, and you explain in your own words. Her notebook fills in as you cover each key point.
4. **Watch her grow.** Rosy goes from Egg to Hatchling, Baby, Juvenile, Adult and Guardian as your ideas reach higher levels.

### The four levels

| Level | What you do |
|---|---|
| Recall | Say what it is |
| Explain | Say why or how |
| Connect | Link to other ideas |
| Apply | Use it in a new case |

An idea moves up a level after two good explanations at its current level. It can't leave Recall until the ideas it builds on reach Explain.

### What's going on behind the scenes

- **Hidden grading.** Each card has 2–4 key points that you don't see. After every message, the AI checks which key points you've covered. It scores how deep your explanation goes (0–3, using the card level's rubric) and notes any misconception.
- **Rosy's moves are chosen by code, not the AI.**
  - If you go off topic, she steers you back.
  - If you say something wrong, she believes it and repeats it back until you correct it. Mix-ups stay on her list until you correct them, even on later cards about the same idea.
  - If key points are missing, she asks a probing question.
  - When everything is covered, she retells the idea and asks "Did I get it right?"
  - The AI only puts the chosen move into words.
- **Spaced repetition.** Each idea has a memory model, R = e^(−t/S). An idea comes back for review when R drops below 0.85. Cards you struggled with come back as **Try again** cards. They're listed under "Questions to practise" on **Topic stats**.
- **Live progress.** The "What Rosy understands" panel updates while you talk. It shows how much Rosy has learned for each idea, plus any mix-ups she still has.

## Running it

You need Node 20 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

Then open http://localhost:5173. The web app runs on port 5173 and the API server on port 8787.

### Using the AI

Cognate uses the Claude API. Put your key in `.env`. The server reads it, and it is never sent to the browser.

```bash
ANTHROPIC_API_KEY=sk-ant-...
MOCK_LLM=0
```

| Setting | What it does |
|---|---|
| `MOCK_LLM=1` | No AI calls and no cost. The **Algorithms** sample works fully; uploading notes doesn't. Best while working on the UI. |
| `CLAUDE_MODEL` | Model for grading, writing cards and reading notes. Default `claude-opus-5-6`; `claude-sonnet-5-6` costs about half as much. |
| `CLAUDE_FAST_MODEL` | Model for wording Rosy's replies. Default `claude-haiku-5-5`. |

The **Algorithms** sample on the start page never calls the AI, whatever the settings, so you can try the whole app for free.

### Other commands

```bash
npm test           # unit tests (vitest)
npm run typecheck  # TypeScript check
npm run build      # production build
npm run models     # re-bake Rosy's 3D models from models-src/
```

### Deploying to Vercel

`vercel.json` builds the web app and runs the API server (`api/index.ts`) as a Vercel Function. In the Vercel project's **Settings → Environment Variables**, add `ANTHROPIC_API_KEY` and `MOCK_LLM=0` (and `CLAUDE_MODEL` if you use it), then redeploy. Vercel takes about 4.5 MB per request, so uploaded files there need to be under about 3 MB.

## Project layout

```
server/        Express API: reads notes, writes cards, grades, words Rosy's replies
  prompts.ts   all prompts sent to Claude
  validate.ts  checks every request and every model answer
shared/        types, the offline grader and Rosy's offline lines (used by both sides)
src/
  learning/    the teaching engine (pure, unit-tested): levels, memory, scheduler, deck, conversation
  state/       useChat: one card's conversation
  components/  React UI
  scene/       the three.js meadow (sky, trees, grass)
  pip/         Rosy's 3D model (model-viewer)
  content/     the bundled Algorithms sample deck
```

Your progress is saved in your browser (localStorage). Nothing is stored on the server, and uploaded files aren't kept after the cards are made.

## Built with

React 19, Vite, TypeScript, Express 5, three.js, `@google/model-viewer` and the Claude API (`@anthropic-ai/sdk`).
