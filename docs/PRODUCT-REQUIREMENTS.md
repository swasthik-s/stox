# STOX Product Requirements

## Vision
STOX is an AI-enabled retail operations and commercial intelligence platform for Al Madina. It connects product, pricing, sales, inventory, supplier and promotion data to support better decisions.

## Business objectives
- Improve market price competitiveness while maximising total gross profit.
- Improve item-master quality and packaging/unit accuracy.
- Reduce preventable inventory and purchasing risk.
- Make replenishment evidence-based using sales and stock movement.
- Plan promotions using contribution and stock constraints.
- Make recommendations explainable, reviewable and auditable.

## Core modules
1. Repricer — category, group and item pricing rules; competitor comparisons; GP guardrails; simulation; approved export.
2. Risk Analyser — pricing, inventory, expiry, purchasing and sales anomaly queues.
3. Order Creator — sales velocity, lead time, safety stock, open orders, pack sizes and supplier constraints.
4. Promotion Hub — campaign setup, bundle economics, promotional GP and performance.
5. Item Master — canonical product records, barcodes, units, categories, costs and verified images.
6. Item Fixer — duplicate candidates, barcode relationships, packaging conversions, bundle-break analysis and stock relationship checks.

## AI principles
- AI supports classification, matching, anomaly investigation, explanations and scenario recommendations.
- Deterministic services own monetary calculations, unit conversions, stock arithmetic and order quantities.
- Every recommendation includes evidence, assumptions, confidence and data freshness.
- Low-confidence or high-impact actions require human review.

## Initial constraints
- Initial data exchange with iTrade is file-based.
- Live iTrade writes are out of scope for the first release.
- Multi-branch capability should be represented in the data model from the beginning.
- Product/barcode/unit relationships must be validated before enabling pricing or replenishment automation.
