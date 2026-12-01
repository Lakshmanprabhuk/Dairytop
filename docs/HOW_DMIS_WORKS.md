# DMIS: how dmis.dairytop.com works

**DMIS (DairyTop Management Information System)** is DairyTop's sales, debtors and finance dashboard. It shows 14 pages of figures from DairyTop's Microfas ERP. The data is refreshed automatically twice a day, and staff open it in any browser at **https://dmis.dairytop.com**.

*Status as of 30 November 2026. Covers the live production site only.*

---

## 1. At a glance

| | |
|---|---|
| **Address** | https://dmis.dairytop.com |
| **Users** | DairyTop management and sales (named accounts) and Knitworks |
| **Built and run by** | Knitworks (Lakshman Prabhu K) |
| **Source code** | GitHub repository `Lakshmanprabhuk/Dairytop`, branch `main` |
| **Hosting** | GitHub Pages (static site, HTTPS, custom domain) |
| **Data source** | Daily Microfas export (ZIP of CSV tables) plus two historical portal workbooks |
| **Refresh** | Automatically at **11:15 and 18:00 IST** every day, and on demand |
| **Data file** | `src/dash.json`, schema **5.0.0**, about 1.3 MB |
| **App** | React 19 + Vite 8 + Apache ECharts 6, one-page app |
| **Languages** | English and Dutch (switch in the top bar and on the login screen) |
| **Cost** | €0: GitHub Pages, GitHub Actions and Google Drive within free limits |

---

## 2. How a day works

```
 Microfas (DairyTop ERP)
   │  Microfas' scheduled export: one ZIP with the full set of tables
   ▼
 SharePoint (DairyTop)
   │  Power Automate flow (Knitworks) copies each new ZIP
   ▼
 Google Drive folder
   │  GitHub Actions "Generate dash.json"  (11:15 and 18:00 IST, or manual)
   │    1. download the newest ZIP (read-only service account)
   │    2. run scripts/generate_data.py  → validates every total
   │    3. commit src/dash.json if anything changed
   │    4. email "dash.json updated" to Knitworks
   ▼
 GitHub repository (main)
   │  GitHub Actions "Deploy to GitHub Pages"  (on every push to main)
   │    npm ci → npm run build (Vite) → publish dist/
   ▼
 https://dmis.dairytop.com   ← users sign in and see the new figures
```

From a new export landing in SharePoint to new figures on screen takes the next scheduled run plus 2–3 minutes for the build. If the export hasn't changed, the generator commits nothing and the site isn't rebuilt.

---

## 3. The data

### 3.1 Sources

**Microfas ZIP** (latest file in the Drive folder; the date in the file name is the export date). Tables used:

| Table | Used for |
|---|---|
| `stat` | Invoice lines: turnover, quantities, tonnes, customers, products, verkopers (the main sales source) |
| `fin_boeking` | Ledger postings: P&L, revenue & costs, ledger, debtor balances |
| `fin_grbrek`, `fin_dagboek` | Ledger accounts and journals |
| `ord_order`, `ord_order_regel` | Orders and order lines: open orders, "delivered, not invoiced", "to deliver" |
| `art`, `art_artikelgroep`, `art_prijskode` | Products, categories, units |
| `art_prijslijst`, `art_prijslijst_regel` | Price lists (a few purchase prices) |
| `rel`, `rel_k_rel__vert`, `alg_land` | Customers, customer ↔ verkoper, countries |
| `con_contract` | Customer contracts |

**Portal workbooks** in `scripts/static_data/`:

- `DT_Portal_Export_2025.xlsx`
- `DT_Portal_Export_Q1_2026.xlsx`

These hold the history before Microfas: January 2025 to March 2026, as monthly totals.

### 3.2 Rules built into the numbers

- **VAT:** every amount is in euros **excluding VAT**. Weights are shown in tonnes.
- **History before Microfas:** January 2025 to March 2026 come from the portal as **monthly totals only**. Week and day drill-down, orders and average order value start in April 2026.
- **Receivables** start with invoices dated **7 April 2026**, when Microfas took over, as agreed with the client.
- **The books (P&L)** start on **1 April 2026**.
- **"Data through"** is capped at the **day before the export date**. Postings dated later, such as webshop payments booked ahead, can't make a month look complete or age receivables too early.
- **Product groups:**
    - Milk powder, Feed, Calf housing, Calf supplies and Perfect Udder are mapped from Microfas categories.
    - Anything unknown is shown as **Other** and listed in the data-quality checks; it is never folded into another group.
- **Product lines** such as Pro Elite, all milk powder, feed and calf pens are defined by group and name rules. Lines can overlap, so they are never added together.
- **Validation:** every run checks its own output before writing anything:
    - the debtors reconciliation closes;
    - each invoice's revenue + VAT equals the amount billed;
    - sales reconcile per month and dimension;
    - invoice revenue ties to ledger revenue, and the books tally with the P&L postings;
    - no month is missing and no portal month overlaps a ledger month.

    If any check fails, the run **stops without writing**, so a bad export can't reach the live site.

### 3.3 What `dash.json` contains

| Block | Content |
|---|---|
| `meta` | Snapshot date, data-through date, receivables start, books opening, schema version |
| `months`, `customers`, `products`, `verkopers`, `categories`, `lines` | Lookup lists |
| `facts` | Compact sales facts (date, customer, product, verkoper, amounts, kg) |
| `invoices`, `ar`, `legacy`, `unallocated`, `recon` | Invoices, open receivables with ageing and days-to-pay, debtor reconciliation |
| `orders`, `openLines`, `cadence`, `reorder` | Orders, open order lines, customer buying rhythm, reorder signals |
| `pnl`, `costs` | Ledger figures per month and account for the P&L pages |
| `margin`, `contracts`, `signed`, `targets` | Margin inputs, contracts, signed totals, targets (when supplied) |
| `quality`, `definitions`, `exports` | Data-quality checks, metric definitions, export settings |

---

## 4. The app

### 4.1 Pages

| # | Section | Page | Shows |
|---|---|---|---|
| 1 | Overview | **Dashboard** | Live KPIs, open orders, monthly trend |
| 2 | Overview | **Revenue Trends** | Revenue over time, period comparison, best month |
| 3 | Performance | **Verkoper** | Verkoper leaderboard and rankings |
| 4 | Performance | **Sales per Verkoper** | Tonnes and pieces per verkoper and product line |
| 5 | Performance | **Customers** | Customers by revenue |
| 6 | Catalogue | **Products** | Product-level revenue |
| 7 | Catalogue | **Products & Prices** | Product groups, price per kg and mix |
| 8 | Catalogue | **Categories** | Categories and product groups |
| 9 | Catalogue | **Markets** | Revenue by country |
| 10 | Channels | **Channel Mix** | Direct sales vs webshop |
| 11 | Debtors | **Receivables** | Open invoices, ageing and the debtors tie-out |
| 12 | Finance | **P&L Summary** | Margins and result from the books |
| 13 | Finance | **Revenue & Costs** | Revenue vs cost accounts |
| 14 | Finance | **Ledger** | Every account in the books |

### 4.2 Features on every page

- **Filters per page:**
    - **Period:** presets plus From/To months.
    - **Compare with:** starts on "No comparison".
    - **Verkoper, Product group, Market:** multi-select.
    - **Drill-down:** Year / Month / Week / Day.
    - **Reset filters.**

    On phones and tablets the filters open as a sheet.

- **Charts:** every panel switches between **Chart** and **Table**, with zoom in/out and full screen. Each KPI card opens the rows behind it.
- **Export:** tables download to **Excel (.xlsx)**, and the top-bar button prints the page to **PDF**.
- **Search:** find a customer, product or verkoper from the top bar.
- **Page zoom** and a "Last update" clock in the top bar.
- **Responsive:** desktop, tablet and phone layouts.

### 4.3 Chatbot (DairyTop Assistant)

- **How it works:** no typing and no AI. The user picks one of **9 topic tiles**, then one of **30+ questions**, and every answer offers **5 follow-up questions**. That makes 299 questions in total.
- **Topics:** Overview & Turnover, Verkopers, Customers, Products & Prices, Product groups, Markets & Channels, Receivables, Finance (P&L), Orders & Data.
- **Privacy:** every answer is **calculated in the browser** from dash.json. Nothing is sent to any server or AI service.
- **Questions adapt to the data:**
    - Periods follow the calendar: this month, last month, year to date, last year.
    - The largest verkopers, customers and products are picked from the current data, so new names appear automatically.
- **Languages:** English and Dutch; switching language updates questions and answers instantly.
- **Footer buttons:** Topics, More questions on the current topic, and **New chat** (the same as **+** in the header).

### 4.4 Sign-in and session

- **Accounts:** DairyTop staff and Knitworks each have a named account; the login screen has its own EN/NL switch.
- **Timeout:** the session ends after **30 minutes without activity**.
- **Settings:** the language choice and last page are remembered in the browser.

---

## 5. Technology and repository layout

| Path | What it is |
|---|---|
| `src/App.jsx` | The whole dashboard (about 4,800 lines): data model on dash.json, filters, the 14 pages, charts, login, sidebar, styles, EN/NL translation |
| `src/ChatBot.jsx` | Chat window: tiles, question lists, answers, follow-ups |
| `src/utils/chatQA.js` | Question bank and answer engine (English + Dutch) |
| `src/dash.json` | The data (written by the generator) |
| `src/assets/` | Logo, chatbot images, sidebar icons |
| `scripts/generate_data.py` | Builds and validates dash.json from the Microfas ZIP and portal workbooks |
| `scripts/static_data/` | Portal workbooks and optional mapping files |
| `scripts/requirements.txt` | Python packages: openpyxl, google-auth, google-api-python-client, python-dotenv |
| `tests/`, `scripts/run-tests.mjs` | Chatbot and data tests, run through Vite against the real app code |
| `.github/workflows/generate_data.yml` | Scheduled data refresh |
| `.github/workflows/deploy.yml` | Build and publish to GitHub Pages |
| `index.html` | Page shell with a Content-Security-Policy |

**Libraries:** react / react-dom 19, echarts 6 with echarts-for-react, xlsx (Excel export), Vite 8 with the React plugin, ESLint.

**Commands:**

```bash
npm install
npm run dev      # local preview on http://localhost:5173
npm run build    # production build in dist/
npm test         # chatbot + data tests
npm run lint
```

---

## 6. Automation and configuration

| Workflow | Trigger | What it does |
|---|---|---|
| **Generate dash.json** | 05:45 UTC (11:15 IST) and 12:30 UTC (18:00 IST) daily; manual "Run workflow" | Python 3.12 → download newest ZIP from Drive → `generate_data.py` → commit `src/dash.json` if changed → email notification |
| **Deploy to GitHub Pages** | Every push to `main`, except changes only under `scripts/`; manual | Node 20 → `npm ci` → `npm run build` → publish `dist/` to Pages |

**Repository secrets** (names only; values live in GitHub settings):

| Secret | Purpose |
|---|---|
| `GH_PAT` | Lets the generator push the updated dash.json |
| `GDRIVE_CREDENTIALS` | Google service account with **read-only** Drive access |
| `DRIVE_FOLDER_ID` | The Drive folder that receives the Microfas ZIPs |
| `RESEND_API_KEY` | Sends the "dash.json updated" email |

**Domain:** `dmis.dairytop.com` is set as the custom domain in the repository's GitHub Pages settings, with HTTPS enforced.

---

## 7. How it was built

| Date | Milestone |
|---|---|
| **14 Jul 2026** | First version: "KnitWorks Sales Dashboard" |
| 15–21 Jul | Dynamic KPIs, login branding, first accounts, date filter, custom domain |
| 20 Aug | First chatbot with a server-side AI proxy |
| 13–18 Oct | Automated daily data refresh with GitHub Actions and Google Drive |
| 28 Oct | UI rebuilt from scratch; debtor management added |
| 6–13 Nov | Chatbot fallback engine and tests; subtitle changed from "AI" to "BI" |
| 16 Nov | New login screen |
| **20 Nov** | **Dashboard rebuilt as the current React app on dash.json (schema 5.0.0)**, with 14 pages and per-page filters |
| 21–25 Nov | Daily exports loaded; data-through and receivables checks |
| **26 Nov** | **AI chatbot replaced by the local tile chatbot** (EN/NL, no network calls) |
| 26 Nov | Generator fix: "data through" capped at the day before the export |
| 26 Nov | UI polish: chart headers on tablet/phone, fixed chatbot header with scrolling tiles, axis titles, always-visible filter borders, chatbot footer with New chat |

The repository has about 350 commits; most are the automatic twice-daily data updates.

---

## 8. Operating it

**Refresh the data now:** GitHub → `Dairytop` → Actions → *Generate dash.json* → **Run workflow**. The site updates 2–3 minutes after the run commits.

**Build from a specific export:**

```bash
python scripts/generate_data.py --zip path/to/export_2026-11-30.zip --out /tmp/data.js --dashboard-out src/dash.json
```

Commit `src/dash.json` and the deploy runs on its own.

**Change the UI:** edit `src/App.jsx` or `src/ChatBot.jsx`, check with `npm run dev`, then push to `main`. Every UI change is reviewed with screenshots for desktop, tablet and phone before it is pushed.

**Add or change a chatbot question:** edit `src/utils/chatQA.js`. Each question has an English text, a Dutch text and one answer function. Then run `npm test`.

**Undo a change:** each UI release has a backup branch, and any single change can also be reverted with `git revert <commit>`.

| Backup branch | Points to the version before |
|---|---|
| `backup-before-local-chatbot` | Tile chatbot replaced the AI chatbot (26 Nov) |
| `backup-before-chat-scroll` | Fixed hero and scrolling tiles in the chatbot |
| `backup-before-axis-fix` | Feed & Milk Powder axis-title fix |
| `backup-before-filter-borders` | Filter borders and chatbot footer buttons |

---

## 9. Known limitations and open items

**Data gaps:**

- **Stock (voorraad)** isn't in the Microfas export yet.
- **Purchase prices** are present for only a few products, so gross margin per product isn't complete.

**Housekeeping:**

- `public/CNAME` still contains an old domain (`www.fmis-ai.com`). Deployments through GitHub Actions use the custom domain from the Pages settings, so the live site isn't affected, but the file should be updated or removed.
