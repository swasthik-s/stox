\# AL MADINA RETAIL INTELLIGENCE

\## Product Requirements \& Technical Architecture

\*\*Document Version:\*\* 1.0  

\*\*Status:\*\* Initial Product Blueprint  

\*\*Project Type:\*\* Internal AI-powered Retail Management Platform



\---



\# 1. Product Vision



Build a unified retail intelligence platform for Al Madina that improves pricing competitiveness, profitability, inventory accuracy, purchasing decisions and promotional performance.



The application will integrate six specialised intelligence engines into one platform, powered by a central product database and shared AI services.



\### Primary business objectives



1\. Remain competitive against Nesto, Viva, Lulu, Carrefour, Union Coop and local supermarkets.

2\. Maximise total gross profit rather than simply maximising GP percentage.

3\. Reduce inventory errors, duplicate products and incorrect unit conversions.

4\. Improve purchasing decisions using actual sales and stock movement.

5\. Create profitable promotions and monitor their performance.

6\. Reduce repetitive manual work through automation.



\# 2. Product Modules



\## 2.1 AI Repricer



\*\*Purpose:\*\* Determine optimal selling prices using costs, GP targets, competitor prices and commercial rules.



Features:

\- Category-level GP configuration.

\- Group-level and individual-item overrides.

\- Competitor price comparison.

\- Known Value Item (KVI) identification.

\- Price positioning index.

\- Minimum GP protection.

\- Maximum GP and pricing guardrails.

\- WAC and purchase-cost analysis.

\- Price rounding and price endings.

\- Promotional price simulation.

\- Bulk price recommendations.

\- Price-change approval.

\- iTrade-compatible CSV export.



Output:

\- Current selling price.

\- Recommended selling price.

\- Target GP.

\- Expected GP.

\- Competitor price gap.

\- Financial impact.

\- Recommendation explanation.



\## 2.2 AI Risk Analyser



\*\*Purpose:\*\* Identify operational, financial and inventory risks before they become losses.



Risk categories:



\*\*Pricing Risk\*\*

\- Selling below cost.

\- Negative GP.

\- Incorrect selling prices.

\- Sudden GP deterioration.



\*\*Inventory Risk\*\*

\- Negative stock.

\- Unusual stock movement.

\- Stock discrepancies.

\- Duplicate stock movements.

\- Incorrect unit conversions.



\*\*Expiry and Wastage Risk\*\*

\- Slow-moving products.

\- Near-expiry inventory.

\- Overstock.

\- Potential wastage.



\*\*Purchasing Risk\*\*

\- Unexpected cost increases.

\- Supplier price discrepancies.

\- Excessive ordering.

\- Unusual purchase quantities.



\*\*Sales Risk\*\*

\- Declining sales velocity.

\- Unusual sales spikes.

\- Products with no recent movement.

\- Revenue deterioration.



Every alert must contain severity, affected items, evidence, potential financial impact and suggested corrective action.



\## 2.3 AI Order Creator



\*\*Purpose:\*\* Generate recommended purchase quantities based on demand, stock and supplier information.



Features:

\- 7/14/30/90-day sales analysis.

\- Average daily sales.

\- Demand forecasting.

\- Stock coverage calculation.

\- Reorder point.

\- Safety stock.

\- Supplier lead-time configuration.

\- Minimum order quantities.

\- Pack-size conversions.

\- Open purchase order reconciliation.

\- Overstock detection.

\- Supplier-wise order grouping.

\- Purchase order generation.

\- Excel/PDF export.



Core calculation:



Reorder Point = Average Daily Sales × Lead Time + Safety Stock



Recommended Order = Target Stock - Available Inventory - Confirmed Incoming Stock



The final order must respect supplier MOQ, order multiples and packaging constraints.



Purchase orders remain drafts until authorised.



\## 2.4 AI Promotion Hub



\*\*Purpose:\*\* Create, calculate and manage profitable promotions.



Promotion types:

\- Buy X Get Y.

\- Bundle pricing.

\- Percentage discounts.

\- Fixed-price promotions.

\- Category promotions.

\- Clearance campaigns.

\- Seasonal promotions.

\- Weekend campaigns.



Features:

\- Promotional GP calculator.

\- Bundle cost calculation.

\- Free-item cost allocation.

\- Promotion simulation.

\- Expected sales-volume scenarios.

\- Promotion start/end dates.

\- Product eligibility.

\- Stock availability checks.

\- Campaign performance analysis.

\- Promotion approval.



Key measurement:



Promotional Gross Profit = Promotional Net Revenue - Promotional Cost of Goods Sold



Promotions should be evaluated on incremental gross profit, not just sales growth.



\## 2.5 AI Item Master



\*\*Purpose:\*\* Maintain a central, reliable product information database.



Features:

\- Bulk Excel/CSV import.

\- Barcode management.

\- Item number management.

\- Category and group classification.

\- Brand identification.

\- Product descriptions.

\- Purchase and selling units.

\- Cost and WAC.

\- Tax information.

\- Product images.

\- Image Fetcher.

\- Missing-image detection.

\- Duplicate image detection.

\- Product search.

\- Item history.



\### Image Fetcher



1\. Read barcode and product information.

2\. Search available image sources.

3\. Identify matching products.

4\. Compare brand, pack size and product description.

5\. Display candidate images.

6\. Allow user confirmation.

7\. Save verified image references.



All image matches must retain their source and confidence information.



\## 2.6 AI Item Fixer



\*\*Purpose:\*\* Detect and recommend corrections for product-master and packaging problems.



This is a core data-quality engine.



\### A. Duplicate Detection

\- Exact duplicate records.

\- Similar product descriptions.

\- Same brand and pack size.

\- Different item numbers for the same product.

\- Potentially duplicated products.



\### B. Multi-Barcode Intelligence

\- Multiple barcodes associated with one product.

\- Alternate barcodes.

\- Outer carton barcodes.

\- Inner pack barcodes.

\- Individual-piece barcodes.



\### C. Packaging Relationships

\- Outer.

\- Inner.

\- PCS.

\- KG.

\- Other packaging units.



\### D. Unit Conversion Validation

\- Incorrect conversion factors.

\- Incorrect stock units.

\- Purchase/sales unit mismatches.

\- Cost recorded against the wrong unit.



\### E. Bundle Break Intelligence

\- Identify negative stock requiring correction.

\- Calculate required bundle quantities.

\- Suggest minimum bundles to break.

\- Calculate remaining individual pieces.

\- Reconcile total cost.

\- Compare alternative breaking combinations.

\- Identify rounding discrepancies.



\### F. Stock Relationship Analysis

\- Outer versus individual stock.

\- Bundle movement consistency.

\- Negative stock investigation.

\- Historical conversion anomalies.



Every finding must include evidence and a proposed correction. Similar-looking items must never be automatically merged without verification.



\# 3. AI Architecture



AI must be embedded in every module rather than functioning only as a standalone chatbot.



\### Three intelligence layers



\*\*Layer 1: Deterministic Calculation Engine\*\*

\- GP calculations.

\- Cost calculations.

\- Unit conversions.

\- Stock calculations.

\- Order quantities.

\- Bundle-break calculations.

\- Financial reconciliation.



\*\*Layer 2: AI Analysis Engine\*\*

\- Product matching.

\- Duplicate detection.

\- Classification.

\- Anomaly investigation.

\- Recommendation generation.

\- Demand analysis.

\- Explanations.



\*\*Layer 3: AI Copilot\*\*

\- Natural-language queries.

\- Cross-module investigation.

\- Context-aware recommendations.

\- Drill-down into records.

\- Action preparation.



AI-generated findings must be grounded in database records and calculation results. The language model must not invent financial values.



\# 4. Central Data Architecture



All modules will share a canonical data model.



\### Core database entities



| Entity | Purpose |

|---|---|

| items | Canonical product records |

| item\_barcodes | Multiple barcode relationships |

| item\_categories | Department/category hierarchy |

| item\_units | Purchase, stock and sales units |

| unit\_conversions | Packaging conversion factors |

| item\_images | Product image references |

| suppliers | Supplier information |

| purchase\_cost\_history | Historical purchase costs |

| stock\_snapshots | Inventory snapshots |

| stock\_movements | Inventory transactions |

| sales\_transactions | Item-wise sales |

| competitors | Competitor records |

| competitor\_prices | Observed market prices |

| pricing\_rules | GP and pricing policies |

| price\_recommendations | Repricer output |

| purchase\_orders | Draft and approved orders |

| promotions | Campaign information |

| promotion\_items | Campaign product records |

| risk\_alerts | Identified risks |

| item\_fix\_findings | Item Fixer findings |

| approvals | Human approval records |

| audit\_logs | System action history |



Every item must have a stable internal ID independent of its barcode or iTrade item number.



This will allow multiple barcodes to refer to the same canonical product.



\# 5. System Architecture



\### Frontend

\- Next.js 15

\- TypeScript

\- Tailwind CSS

\- HeroUI v3 (@heroui/react + @heroui/styles)

\- Responsive PWA architecture



\### Backend

\- Python

\- FastAPI

\- Modular service architecture

\- REST APIs



\### Database

\- PostgreSQL

\- Supabase

\- Indexed item and barcode searches



\### Data Processing

\- Python

\- Polars

\- Pandas where appropriate

\- Background processing workers



\### Infrastructure

\- Vercel for frontend.

\- Python API hosting.

\- Supabase for database and authentication.

\- Object storage for product images and imports.

\- Redis for background queues and caching.



\### Integration

\- Excel and CSV imports.

\- iTrade exports.

\- Scheduled Windows agent as a future integration.

\- Direct database integration only after technical and access verification.



\# 6. Application Navigation



1\. Overview

2\. AI Workspace

3\. Item Intelligence

&#x20;  - Item Master

&#x20;  - Image Fetcher

&#x20;  - Item Fixer

&#x20;  - Barcode Manager

&#x20;  - Unit \& Packaging Manager

4\. Pricing Intelligence

&#x20;  - Repricer

&#x20;  - Competitor Monitor

&#x20;  - GP Rules

&#x20;  - Price Simulator

5\. Inventory Intelligence

&#x20;  - Risk Analyser

&#x20;  - Stock Analysis

&#x20;  - Bundle Break

&#x20;  - Variance Investigation

6\. Purchasing Intelligence

&#x20;  - Order Creator

&#x20;  - Supplier Analysis

&#x20;  - Purchase History

7\. Promotion Intelligence

&#x20;  - Promotion Hub

&#x20;  - Promotion Simulator

&#x20;  - Campaign Reports

8\. Reports

9\. Approvals

10\. Administration



\# 7. Data Import Strategy



The first release will operate independently of iTrade.



Supported imports:

\- Item Master.

\- Item-wise sales report.

\- Stock report.

\- Purchase report.

\- Supplier information.

\- Competitor price surveys.



\### Import workflow



1\. Upload file.

2\. Identify file type.

3\. Map columns.

4\. Validate records.

5\. Detect duplicate records.

6\. Preview rejected rows.

7\. Confirm import.

8\. Save import history.



Important requirements:

\- Preserve leading zeros in barcodes.

\- Support large datasets.

\- Detect incorrect data types.

\- Never silently discard records.

\- Record import errors.

\- Support repeat imports without unintended duplication.



\# 8. Security and Approval Framework



Roles:



\- Administrator.

\- Management.

\- Pricing Manager.

\- Purchasing Staff.

\- Inventory Staff.

\- Viewer.



All financially significant actions must be permission-controlled.



Actions requiring approval:

\- Selling-price changes.

\- Product merges.

\- Barcode relationship changes.

\- Stock corrections.

\- Bundle-break adjustments.

\- Purchase order submission.

\- Promotion activation.



All changes must retain:

\- Previous value.

\- New value.

\- User.

\- Timestamp.

\- Reason.

\- Approval status.



\# 9. Development Roadmap



\### Phase 0 — Documentation and Foundation

\- Product requirements.

\- Technical architecture.

\- Database schema.

\- UI design system.

\- Repository structure.

\- Development environment.



\### Phase 1 — Core Data Platform

\- Authentication.

\- Item Master.

\- Bulk imports.

\- Category management.

\- Barcode management.

\- Unit conversion engine.



\### Phase 2 — Item Fixer

\- Duplicate detection.

\- Multi-barcode relationships.

\- Outer/inner/PCS validation.

\- Bundle Break Intelligence.

\- Correction recommendations.



\### Phase 3 — Repricer

\- Category GP rules.

\- Item-level pricing rules.

\- Price calculations.

\- Competitor comparison.

\- Price simulation.



\### Phase 4 — Risk Analyser

\- Negative stock detection.

\- Cost and pricing risks.

\- Inventory anomalies.

\- Wastage and expiry analysis.



\### Phase 5 — Order Creator

\- Sales analysis.

\- Stock coverage.

\- Reorder calculations.

\- Supplier order generation.



\### Phase 6 — Promotion Hub

\- Promotion creation.

\- Bundle calculations.

\- Promotional profitability.

\- Campaign reports.



\### Phase 7 — Advanced AI

\- Contextual AI Copilot.

\- Cross-module recommendations.

\- Advanced demand forecasting.

\- Automated data retrieval.

\- iTrade integration.



\# 10. Non-Functional Requirements



\- Support at least 300,000 product records.

\- Background processing for bulk imports.

\- Responsive desktop and mobile interfaces.

\- Indexed searches for item number and barcode.

\- Auditability of all important operations.

\- Role-based access control.

\- Data validation before financial calculations.

\- Database backups and recovery.

\- No destructive automatic changes.

\- Modular services that can be independently upgraded.



\# 11. Initial Acceptance Criteria



The foundation is considered ready when:



1\. An iTrade Item Master can be imported successfully.

2\. Barcode leading zeros remain intact.

3\. Product searches work by barcode and item number.

4\. Multiple barcodes can be linked to one canonical item.

5\. Unit conversions can be configured and validated.

6\. Duplicate candidates can be identified.

7\. All imported records can be traced to their source.

8\. Users can review and approve proposed corrections.

9\. All critical changes are auditable.

10\. The system can process the initial 300,000-item dataset without requiring the entire dataset to load into the browser.



\# 12. Product Development Principles



1\. One central product database.

2\. One consistent unit-conversion engine.

3\. One shared calculation framework.

4\. AI integrated into every module.

5\. Human approval for consequential actions.

6\. No unverified financial calculations.

7\. No automatic product merging.

8\. No direct live iTrade modification in the initial release.

9\. Every recommendation must be explainable.

10\. Every action must be traceable.



\---



\*\*END OF INITIAL PRODUCT BLUEPRINT\*\*



\*\*Next milestone:\*\* Database Architecture \& Repository Foundation.


