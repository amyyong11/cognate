// Local dev server. On Vercel, api/index.ts serves the same app as a function instead.
import app, { modeLabel } from './app.js';

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => {
  console.log(`Cognate API on http://localhost:${port} (${modeLabel})`);
});
