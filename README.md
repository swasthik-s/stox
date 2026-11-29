# STOX — AI Retail Intelligence

STOX is an AI-powered retail operations and commercial intelligence platform being designed for Al Madina.

## Core modules
- **Repricer:** competitive pricing, GP guardrails and price recommendations.
- **Risk Analyser:** pricing, inventory, purchasing, expiry and sales risk detection.
- **Order Creator:** sales-driven replenishment and supplier order drafts.
- **Promotion Hub:** promotion planning, bundle economics and campaign analysis.
- **Item Master:** canonical product data, barcode management and verified product images.
- **Item Fixer:** duplicate candidates, multi-barcode relationships, packaging conversions, bundle-break analysis and stock relationship checks.

## Current build status
The `frontend-foundation` branch contains the initial Next.js frontend shell and product documentation. The current interface uses clearly labelled demo/empty states and is not connected to live business data.

## Technology direction
- Next.js 15, React 19 and TypeScript
- Tailwind CSS 4 and Lucide icons
- FastAPI backend (planned)
- PostgreSQL / Supabase (planned)
- Polars-based bulk data processing (planned)

## Run locally
Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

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
