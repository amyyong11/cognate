// Vercel Function: serves the whole /api/* server (vercel.json sends every /api path here).
// The Anthropic key is read from the project's environment variables on Vercel, never sent to the browser.
import app from '../server/app.js';

export default app;
