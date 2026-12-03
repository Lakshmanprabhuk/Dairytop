# DairyTop Business Intelligence (React)

Sales, debtors and finance dashboard for DairyTop. Every figure comes from **`dash.json`** (Microfas extract, schema 5.0.0), stored in the private Supabase Storage bucket `dmis` and downloaded only after sign-in.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm test           # chatbot + data tests
npm run lint
```

Sign in with the same accounts as before.

## Files

| Path | What it is |
|---|---|
| `src/App.jsx` | The whole dashboard: data model on dash.json, filters, all 14 pages, charts, login, sidebar, styles |
| `src/utils/dmisData.js` | Supabase sign-in (username → `<username>@dmis.dairytop.com`), session, and the real-progress download of dash.json |
| `src/ChatBot.jsx` | Chat window (UI): 9 topic tiles, question lists, answers, follow-ups |
| `src/utils/chatQA.js` | Question bank and answer engine (English + Dutch), calculated from dash.json in the browser |
| `src/assets/` | Logo, chatbot images, sidebar icons |
| `tests/chat.test.mjs`, `scripts/run-tests.mjs` | Tests, run through Vite so they use the real app code |

## Chatbot

- No typing and no AI: users pick one of 9 topic tiles, then one of 30+ questions; every answer has 5 follow-up questions.
- Every answer is calculated **in the browser** from dash.json. Nothing is sent to any server or AI service.
- The questions adapt to the data: periods, and the largest verkopers, customers, products, product groups and markets are picked from the current data, so new names appear automatically.
- English and Dutch: questions and answers follow the EN/NL switch.
- To add or change a question, edit `src/utils/chatQA.js`.

## Data notes

- Amounts are euros excl. VAT. Weights are shown in tonnes.
- Jan 2025 – Mar 2026 come from the former portal: monthly totals only (no weeks, days or invoices). Week/day drill-down, orders and average order value start Apr 2026.
- Receivables start with invoices of 7 Apr 2026; the books (P&L) start 1 Apr 2026.
- Filters are per page; Compare with starts on "No comparison".
- Language: EN / NL switch in the top bar (and on the login screen). English is the default; the choice is remembered in the browser. Data names (customers, products, ledger accounts) are never translated.
- Overview open-order cards count open order lines with stage "delivered, not invoiced" or "to deliver"; "due by month end" = due today or earlier plus due until the last day of the month. Lines without a price in Microfas are listed but have no value.
- Voorraad (stock level) and gross margin wait for the Microfas export: stock is not in dash.json yet, and purchase prices are only present for a few products.


## Supabase (production setup)

- Sign-in: Supabase Auth (users are managed in the Supabase dashboard; sign-ups are off). Login history: `dmis.login_history` (via triggers on `auth.sessions`).
- Data: `dash.json` in the private bucket `dmis`; only signed-in users can read it. The loading screen shows the real download and opens the dashboard only when the data is ready.
- Daily update: Supabase cron (Mon–Sat 09:00 IST) starts the `Generate dash.json` workflow, which runs `scripts/generate_data.py --upload-supabase`.
- Build variables (Actions → Variables): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Secret: `SUPABASE_SECRET_KEY` (workflow only).
- Tests: `DASH_JSON=/path/to/dash.json npm test` (the data is not in the repo).

## Production hosting and notifications

The frontend is published from this repository's `main` branch to GitHub Pages at https://dmis.dairytop.com. Pages receives only the Supabase URL and publishable key at build time. The server secret is used only by the data workflow.

Supabase cron dispatches this repository Mon–Sat at 09:00 IST. The workflow validates the latest export, uploads `dmis/dash.json`, then comments on issue #1 so GitHub can deliver the existing email notification. An upload failure sends no success comment. No data commit or Pages rebuild is needed for a data refresh. Branch runs write separate preview objects and send no production notice.

See [operations and rollback](docs/HOW_DMIS_WORKS.md) before changing production automation.
