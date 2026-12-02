# STOX — AI Retail Intelligence

STOX is an AI-assisted retail operations and commercial intelligence platform being designed for Al Madina.

## Core modules

- **Repricer:** competitive pricing, gross-profit guardrails and price recommendations.
- **Risk Analyser:** pricing, inventory, purchasing, expiry and sales risk detection.
- **Order Creator:** sales-driven replenishment and supplier order drafts.
- **Promotion Hub:** promotion planning, bundle economics and campaign analysis.
- **Item Master:** canonical product data, barcode management and verified product images, with portfolio analytics, a virtualised grid built for 300k+ SKUs and batched multi-row edits.
- **Item Fixer:** duplicate candidates, multi-barcode relationships, packaging conversions, bundle-break analysis and stock relationship checks.

## Current status

The `frontend-foundation` branch contains a Next.js application shell, a complete **HeroUI v3** redesign, and product documentation. The interface is a frontend prototype with clearly labelled demo and empty states. It is not connected to live iTrade data or a production backend. It can optionally persist its workspace to **Supabase Postgres** with the cloud sync described in [`docs/SUPABASE-SYNC.md`](docs/SUPABASE-SYNC.md); without Supabase env values the app runs locally.

Eleven modules are wired into a shared shell: Overview, AI Workspace, Item Master, Item Fixer, Repricer, Risk Analyser, Order Creator, Promotion Hub, Reports, Approvals, Administration. Features include a deterministic calculation engine, grounded Copilot API, automatic catalogue sync from Supabase, CSV export, human-approval queue + audit trail, role-based access control, a virtualised catalogue grid with batched bulk operations, dark mode, and responsive mobile navigation.

## Technology

- Next.js 15, React 19 and TypeScript
- **HeroUI v3 (`@heroui/react` + `@heroui/styles`)** — complete component library, Tailwind CSS 4 tokens, built-in light/dark theme
- Tailwind CSS 4 and Lucide icons
- Node.js 22
- **Supabase** (`@supabase/supabase-js`) with a workspace sync RPC and Row Level Security
- FastAPI backend (planned)
- Polars-based bulk data processing (planned)

## Run locally

Requirements: Node.js 22.x and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Real capabilities in this build

- **Product images are real.** Click a thumbnail in Item Master (or *Fix image* on the product
  page) to open the image fixer. It searches images from the item description, scores every
  result against the name, brand and pack size, and shows the ranked candidates with their
  source site. The same dialog can look the barcode up in the public Open Food Facts / Beauty /
  Pet Food / Products databases. Nothing is attached until a user picks an image; a link can be
  pasted instead, and the current image can be removed. `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_ID`
  switch the search to Google; without them a keyless public image index answers and the dialog
  says which one it used. Set `STOX_CONTACT_EMAIL` for the Open *Facts requests.
- **The Repricer covers the whole catalogue, not a fixed category list.** Every category that appears
  in the item master gets its own rule table — target, floor, ceiling, pricing strategy (target margin,
  match lowest, undercut, premium, hold), competitor offset and a maximum move per batch. New
  departments are seeded from their retail family (dairy, pantry, personal care…) the first time they
  are imported. Each recommendation reports the guardrail that shaped it, and price-point rounding can
  no longer push a price above the competitor cap or the change limit.
- **Bulk and autonomous image finding.** Item Master → *Auto-find images* walks every item without a
  photo (or the current view, or the whole catalogue), scores a web image for each name/brand/size and
  attaches anything at or above the confidence threshold; *Bulk images* runs the same search in review
  mode where each candidate needs a click. Both fall back to the barcode databases when the description
  search is weak.
- **Item Master is built for catalogue scale.** The grid is virtualised: only the ~40 visible rows
  are mounted, so 300k+ SKUs scroll and filter without DOM growth. Filtering runs against a deferred
  query, the analytics engine aggregates the whole catalogue in one linear pass, and CSV export is
  streamed in 5,000-row batches. Selecting all applies to the current view, and *Batch edit* applies
  category, brand, supplier, KVI, price or cost changes in chunks (500–10,000 rows) with a progress
  bar and a stop button; the page applies the finished patch set in a single state update. Catalogues
  above 20,000 rows stay in memory instead of localStorage, and cloud auto-sync is skipped for them.
- **Item Master analytics.** Six portfolio KPIs plus margin distribution, stock/expiry risk signals,
  category value mix, the top SKUs by stock value with concentration, and data-quality coverage
  (missing cost, image, barcode) recompute from the full catalogue whenever data changes. The whole
  dashboard sits behind a *Catalogue insights* dropdown that is collapsed by default (one summary line
  stays visible) so the grid owns the page.
- **Product detail pages.** Opening a product name in Item Master opens an addressable page
  (`#item-<id>`, so browser Back works) with the pack shot, identity and barcodes, the category rule and
  recommended price with its guardrail, the competitor ladder with price gaps, stock cover and the next
  replenishment suggestion, inline price/cost/stock editing, and that item's audit trail. Price changes
  from the page still go through Approvals.
- **The Copilot is grounded.** `/api/copilot` builds a deterministic fact digest (margins, risks,
  duplicate groups, bundle-break candidates, competitor gaps, replenishment needs) and, when
  `OPENAI_API_KEY` is set, asks an OpenAI-compatible Chat Completions model to answer using only
  that digest — item highlights are re-hydrated from real records. Without a key it falls back to
  the built-in deterministic answers. Copy `.env.example` to `.env.local` to configure either.
- **Approvals now change data.** A price change rewrites prices, a merge combines stock, barcodes
  and Open POs, a PO approval adds the ordered quantities to open PO cover, a promotion approval
  marks its items as promoted, and SKU removal goes through the approval queue instead of an
  instant delete.
- **The workspace survives a refresh.** Items, approvals, the audit trail, the active role and
  Repricer category rules persist in `localStorage` (Supabase sync still overrides on a pull).

## Connect Supabase (optional)

The app works locally without a database. To sync the shared workspace:

1. Copy `.env.example` to `.env.local` and add your project URL and
   **publishable** key (never a service_role key).
2. In the app, open **Administration → Supabase cloud sync → Copy setup SQL**
   and run it in the Supabase SQL editor.
3. Click **Retry**, then **Pull cloud to local** if you want the saved workspace.

Full setup, schema and troubleshooting: [`docs/SUPABASE-SYNC.md`](docs/SUPABASE-SYNC.md).

**Live shared catalogue.** Every module reads one shared catalogue store filled
from the real `public.itemmaster` table (item number, barcode, category, brand
from `product_group`, cost/WAC, stock, unit and `sales_inc_vat` as the shelf
price), so a row changed anywhere appears in every module — Overview, Item
Master, Item Fixer, Repricer, Risk Analyser, Order Creator, Promotion Hub,
Reports, Approvals and AI Workspace. Sync is silent: after the first full read
it applies Supabase Realtime changes and pulls rows newer than the last
`updated_at` every 60 seconds, with a row-count probe every 10 minutes and a
full silent reload every 15 minutes as a safety net. That table needs read
access for the publishable key: run
`supabase/migrations/202612010001_itemmaster_read.sql` once; for instant
Realtime updates also run
`supabase/migrations/202612020001_itemmaster_realtime.sql`. Without the read
policy the table answers with zero rows, so the sync chip in the top bar reports
Row Level Security. A 300k+ row table is read 1,000 rows per request, five
requests at a time. There is no demo dataset and no CSV item-master import: the
saved master is the only source of catalogue rows.

The cloud card exposes a shared **public workspace**. Add Supabase Auth and
membership-scoped RLS policies before storing real commercial data.

## Validation

Run the same checks used by the GitHub Actions workflow before deploying:

```bash
npm run check
npm run build
```

- `npm run lint` checks ESLint.
- `npm run typecheck` checks TypeScript.
- `npm run build` creates the production Next.js build.
- GitHub Actions runs all three checks on pushes and pull requests to `main` and `frontend-foundation`.

A dependency lockfile has not yet been generated. Until one is committed, installs use the exact direct dependency versions in `package.json`, but transitive dependency resolution is not fully locked. Generate and commit `package-lock.json` with `npm install` before treating installs as fully reproducible.

## Deploy to Vercel

1. Import `swasthik-s/stox` into Vercel.
2. Select the `frontend-foundation` branch for the initial preview deployment.
3. Set the framework preset to **Next.js**.
4. Use **Node.js 22.x** in Project Settings → General → Node.js Version.
5. Keep the standard Next.js build command: `npm run build`.
6. Deploy only after the GitHub Actions validation passes.

No custom Vercel output directory or static export setting is required. Do not configure the project as a static export; it is a standard Next.js application.

## Development sequence

1. Frontend shell and reusable UI system
2. Module-specific frontend workflows
3. Backend API, authentication and permissions
4. Database schema and import pipelines
5. Deterministic pricing, inventory, bundle and purchasing engines
6. AI analysis and recommendation services
7. iTrade import/export integration

## Safety and data integrity

- Deterministic services own financial calculations, stock arithmetic and unit conversions.
- AI assists with matching, classification, anomaly investigation and explanations.
- High-impact changes require authorised approval and audit history.
- No live iTrade writes are included in the current build.
- Never put database credentials or private API keys in client-side code.
