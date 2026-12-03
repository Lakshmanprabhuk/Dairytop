// Loads the app's real modules through Vite (JSX, JSON and images handled), then runs tests/*.test.mjs.
import { createServer } from 'vite';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  // The data is no longer in the repo: tests read a local copy (DASH_JSON, default ./dash.json).
  const dataPath = process.env.DASH_JSON || 'dash.json';
  if (!existsSync(dataPath)) { console.error(`Tests need a dash.json: set DASH_JSON=<path> (looked for ${dataPath}).`); process.exit(1); }
  const app = await server.ssrLoadModule('/src/App.jsx');
  app.setDashData(JSON.parse(readFileSync(dataPath, 'utf8')));
  globalThis.__DT = {
    app,
    qa: await server.ssrLoadModule('/src/utils/chatQA.js'),
  };
  for (const f of readdirSync('tests').filter(n => n.endsWith('.test.mjs')).sort()) await import(pathToFileURL('tests/' + f).href);
} finally {
  setTimeout(() => server.close(), 0);
}
