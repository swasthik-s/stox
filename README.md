# STOX — AI Retail Intelligence

STOX is an AI-assisted retail operations and commercial intelligence platform being designed for Al Madina.

## Core modules

- **Repricer:** competitive pricing, gross-profit guardrails and price recommendations.
- **Risk Analyser:** pricing, inventory, purchasing, expiry and sales risk detection.
- **Order Creator:** sales-driven replenishment and supplier order drafts.
- **Promotion Hub:** promotion planning, bundle economics and campaign analysis.
- **Item Master:** canonical product data, barcode management and verified product images.
- **Item Fixer:** duplicate candidates, multi-barcode relationships, packaging conversions, bundle-break analysis and stock relationship checks.

## Current status

The `frontend-foundation` branch contains the initial Next.js application shell and product documentation. The interface is currently a frontend prototype with clearly labelled demo and empty states. It is not connected to live iTrade data, a backend, or a database. Module navigation is currently contained in the overview page; detailed module workflows are not implemented yet.

## Technology

- Next.js 15, React 19 and TypeScript
- Tailwind CSS 4 and Lucide icons
- Node.js 22
- FastAPI backend (planned)
- PostgreSQL / Supabase (planned)
- Polars-based bulk data processing (planned)

## Run locally

Requirements: Node.js 22.x and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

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
