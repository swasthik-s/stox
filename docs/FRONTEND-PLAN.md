# STOX Frontend Plan

## Goals
- Establish a consistent enterprise retail workspace.
- Support desktop-first operational workflows and responsive mobile access.
- Provide a shared navigation shell and contextual AI interaction pattern.
- Keep all demo data visibly distinguished from live data.
- Build reusable tables, filters, metric cards, status indicators, review queues and approval surfaces.

## Design direction
- Brand: STOX.
- Positioning: AI Retail Intelligence.
- Visual language: **complete HeroUI v3** (`@heroui/react` + `@heroui/styles`, Tailwind CSS 4 tokens), compound components, restrained monochrome accent, clear data density and accessible contrast.
- Light and dark themes (HeroUI `useTheme`, `.dark` / `data-theme`), responsive mobile navigation (`Sheet`).
- Shared HeroUI kit in `components/ui`: `PageHeader`, `MetricCard`, `PanelCard`, `StatusChip`, `TablePagination`, `EmptyPanel`, `CellNumberInput`.
- Interaction: fast search (`SearchField`, ⌘K), keyboard-friendly controls, explicit empty states (`EmptyState`), toasts (`toast`), clear loading/error states, `AlertDialog` confirmation for consequential actions, and a human-approval queue.

## Navigation
1. Overview
2. Repricer
3. Risk Analyser
4. Order Creator
5. Promotion Hub
6. Item Master
7. Item Fixer
8. Settings and administration

## Frontend milestones
### F1 — Shell and overview
- App layout, sidebar, header, workspace context.
- Responsive navigation.
- Overview metrics and empty states.
- Demo data labelling.

### F2 — Shared components
- Data table, search, filter bar, pagination.
- Import wizard and validation preview.
- Detail drawer and bulk selection.
- AI insight panel and evidence references.
- Approval and audit components.

### F3 — Module workflows
- Item Master and Item Fixer.
- Repricer and competitor comparisons.
- Risk queues.
- Order planning.
- Promotion planning.

### F4 — API integration
- Typed API client.
- Authentication and permissions.
- Server-side data fetching.
- Loading, error and empty states.

## Frontend constraints
- No direct database credentials in the browser.
- No financial calculations delegated solely to an LLM.
- No destructive actions without explicit confirmation and permission checks.
- Do not present sample metrics as live business results.
