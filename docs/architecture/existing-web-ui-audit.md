# Existing STOX web UI audit (desktop Phase 0)

Audited branch: `main` (clean tree), HEAD `1618ffa` — "Add Supabase authentication and user management".
Date: 2026-12-02. Blueprint: `STOX_Desktop_Complete_Build_Blueprint.md`.

This document records what the current web application actually does. It contains no
proposed rewrite and no claim that anything was changed.

## 1. Runtime and toolchain

| Item | Found |
| --- | --- |
| Framework | Next.js `15.5.29` (App Router, `app/`) |
| React | `19.1.1` |
| TypeScript | `5.9.3`, `strict: true` |
| Styling | Tailwind CSS `4.1.14` (`@tailwindcss/postcss`) |
| Components | HeroUI v3 `@heroui/react` `3.2.8`, Lucide `0.468.0` |
| Data | `@supabase/supabase-js` `2.120.0`, Dexie `4.4.7` |
| Lockfile | `package-lock.json` committed |
| Engines | `node >=22 <23`; this machine runs Node `26.13.1`, npm `11.20.0` |
| CI | `.github/workflows/ci.yml`: `npm install`, `npm run check`, `npm run build` on `main` and `frontend-foundation` |
| Rust | **not installed** (`rustc`, `cargo`, `rustup` all absent; no `~/.cargo`) |
| Native build tools | **no MSVC** (`cl.exe`/`vswhere.exe` absent) |
| WebView2 runtime | present (`158.0.4370.45`) |

Baseline recorded during this audit:

- `npm run check` — exit 0 (ESLint 0 errors, 2 unused-prop warnings; `tsc --noEmit` clean).
- `npm run build` — exit 0. 8 app routes: `/` static (298 kB route, 440 kB first load,
  prerendered) and 5 dynamic API routes (`/api/copilot`, `/api/image-proxy`,
  `/api/image-search`, `/api/product-image`, `/api/setup-sql`), plus `/_not-found`.

Tauri cannot be built or verified on this machine until Rust and the MSVC build tools are
installed. WebView2 alone is not sufficient.

## 2. UI entry points and module map

- `app/layout.tsx` — root layout and metadata. No `next/font`, no server components
  beyond the shell.
- `app/providers.tsx` — client providers; only HeroUI `Toast.Provider`.
- `app/page.tsx` — 899 lines, `"use client"`. The whole application shell lives here:
  `NAV_ITEMS` (11 modules), `GROUPS` (7 navigation groups), `MODULE_EYEBROW`, the login
  gate, the module render switch, global search (⌘K), `#item-<id>` product routing,
  desktop/mobile sidebars, sync chip, theme toggle and footer.
- `components/` — 23 module components (Overview, AI Workspace, Item Master, Item Table,
  Item Fixer, Repricer, Risk Analyser, Order Creator, Promotion Hub, Reports, Approvals,
  Administration, Login, Catalogue skeleton, analytics, image dialogs, bulk edit, cloud sync
  panel, sync status, theme toggle, app sidebar).
- `components/ui/` — shared kit (`PageHeader`, `MetricCard`, `PanelCard`, `StatusChip`,
  `TablePagination`, `EmptyPanel`, `CellNumberInput`, …).
- `app/globals.css` — Tailwind 4 theme tokens and HeroUI styles.

Modules wired today: Overview, AI Workspace, Item Master, Item Fixer, Repricer, Risk
Analyser, Order Creator, Promotion Hub, Reports, Approvals, Administration. There is no
ZPL Studio module in this checkout (the separate ZPL integration spec is not implemented
here yet).

## 3. State management

- React local state in `app/page.tsx`: active module, global search, product detail id,
  mobile navigation, dismissed risks.
- Persisted workspace via `lib/use-persisted-state.ts` → `localStorage` keys:
  `stox.v1.items`, `approvals`, `auditLog`, `isDemo`, `role`, `users`, `currentUserId`,
  `pricingRules`, `catalogSettings`, `catalogInsights`.
- Shared live catalogue via `lib/catalogue-store.ts`: a module-level store read with
  `useSyncExternalStore`; every module reads the same array.
- Cloud workspace sync via `lib/use-cloud-sync.ts`: explicit status machine
  (`disabled|connecting|syncing|synced|error|offline`), 1.2 s debounce, a single in-flight
  save with one queued snapshot, and a sampled hash for catalogues above 5,000 rows.
  Snapshots above 20,000 rows are never pushed.
- Local replica via `lib/local-db/*` (Dexie) and `lib/ghost-sync/engine.ts`: `items`,
  `syncMeta`, `pendingOps`, `deletedRecords` tables. `ghostSync.pull()` is implemented;
  `push()` is an explicit no-op and the outbox/tombstone tables are defined but not written.
- Session via `lib/auth.ts` → `localStorage` key `stox.v1.session`.

## 4. Persistence flow as it exists

1. `localStorage` — the primary workspace persistence (items, approvals, audit, users,
   role, settings). Arrays above 20,000 entries are skipped; writes are debounced 300 ms.
2. IndexedDB `stox-catalogue` — a saved catalogue snapshot (`snapshot` store, key `items`)
   read at boot so the app opens already in sync; the snapshot is rewritten in the
   background (`lib/catalogue-cache.ts`).
3. IndexedDB/Dexie `stox_local` — schema v1 (`items`, `syncMeta`, `pendingOps`,
   `deletedRecords`), written in bulk after the Supabase catalogue loads.
4. Session object in `localStorage` (plain JSON, no OS keychain).

Nothing is encrypted at rest, and there is no SQLCipher database.

## 5. Existing Supabase flow

- One browser client with the publishable (anon) key only — `lib/supabase/client.ts`.
  No service-role key anywhere in the repository.
- Catalogue reads (`lib/supabase/itemmaster.ts`): `public.itemmaster`, 1,000-row pages,
  five pages in parallel, `updated_at` incremental pull, optional row-count probe.
  A full scan of the ~314k-row table is the source of catalogue rows; there is no import.
- Supabase Realtime `postgres_changes` on `public.itemmaster` (INSERT/UPDATE/DELETE).
- Workspace store (`lib/supabase/workspace.ts`): `stox_workspaces`, `stox_items`,
  `stox_approvals`, `stox_audit_events`, and the `stox_save_workspace` RPC.
- Auth RPCs (`lib/auth.ts`, migration `202612030001_user_auth.sql`):
  `stox_authenticate`, `stox_session_user`, `stox_logout`, `stox_list_users`,
  `stox_create_user`, `stox_update_user`, `stox_delete_user`, `stox_reset_password`,
  `stox_change_password`. Passwords are bcrypt via `pgcrypto`.
- Migrations (all applied manually in the SQL editor): `202611300001_initial_schema`,
  `202611300002_blueprint_entities`, `202611300003_workspace_sync`,
  `202612010001_itemmaster_read`, `202612020001_itemmaster_realtime`,
  `202612030001_user_auth`.

## 6. Server-dependent routes and features

Exactly five API routes; there are **no** server actions, no `"use server"`, no
`server-only` imports, no middleware, no dynamic route segments, and no `next/*` runtime
imports anywhere in `app/`, `components/` or `lib/` (verified by code search):

| Route | Dependency |
| --- | --- |
| `POST /api/copilot` | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`; server-only keys; no auth or rate limit |
| `GET /api/image-proxy` | Streams remote images; private-host (SSRF) block; image content-type check |
| `GET /api/image-search` | `GOOGLE_CSE_API_KEY` / `GOOGLE_CSE_ID`, keyless public fallback, in-process cache |
| `GET /api/product-image` | Open Food/Beauty/Pet/Products Facts; in-process cache; upstream rate limit |
| `GET /api/setup-sql` | `node:fs/promises` reads `supabase/migrations/202611300003_workspace_sync.sql` from `process.cwd()`; `next.config.ts` includes the file via `outputFileTracingIncludes` |

Only `/api/setup-sql` uses Node filesystem APIs. The other four are fetch-only and can be
re-hosted or reproduced natively.

## 7. Browser-only APIs used

- `window.localStorage` (`lib/auth.ts`, `lib/use-persisted-state.ts`) — session and workspace.
- `indexedDB` (`lib/catalogue-cache.ts`, Dexie in `lib/local-db/dexie.ts`).
- `window.location.hash` / `window.history.replaceState` (`app/page.tsx`) — product pages.
- `setTimeout` / `setInterval`, `visibilitychange` (`lib/catalogue-store.ts`, cloud sync).
- `requestAnimationFrame` (`components/ItemTable.tsx`) — virtualised grid.
- `document.createElement("a")` + `Blob` (`lib/csv.ts`) — CSV downloads.
- `navigator.clipboard` (`components/CloudSyncPanel.tsx`) — copy setup SQL.
- `navigator.onLine`, `online`/`offline` events (`lib/use-cloud-sync.ts`).
- `window` `storage` events (`lib/use-local-items.ts`).

All of these sit inside effects or event handlers, so a Chromium/WebView2 shell supports
them. OS-specific behaviour (native dialogs, credential store, printer spooler, file
association) is absent.

## 8. Where business calculations live

- `lib/retail-math.ts` — GP/margin, risks, bundle breaks, competitor statistics,
  duplicate barcodes, money formatting. Pure functions, no I/O.
- `lib/pricing-rules.ts` — category pricing rules and strategies.
- `lib/catalog-analytics.ts` — portfolio analytics.
- `lib/copilot-context.ts` — deterministic fact digest for the Copilot.
- `lib/csv.ts` — export serialisation plus a DOM download.
- `app/page.tsx` — approval side effects (price rewrite, merge, PO accumulation,
  promotion marking, stock fix) applied directly to React state.

## 9. Existing import/export behaviour

- **Export:** CSV from Item Master and Reports through `lib/csv.ts` (Blob + anchor,
  streamed in 5,000-row batches). No XLSX.
- **Import:** none for the item master. The catalogue is read from Supabase only; there is
  no CSV/XLSX catalogue import.
- **Setup SQL:** copied to the clipboard for the operator to run manually; never applied
  by the app.
- **Images:** remote candidates are fetched and attached by the operator; no product-data
  import.

## 10. Components reusable without modification

Every module component, `components/ui/*`, `lib/types.ts`, `lib/retail-math.ts`,
`lib/pricing-rules.ts`, `lib/catalog-analytics.ts`, `lib/copilot-context.ts`,
`lib/use-persisted-state.ts` (browser storage), `lib/catalogue-store.ts` and the Dexie
replica are plain React/TypeScript. Because no file imports `next/link`, `next/image`,
`next/navigation`, `next/router`, `next/headers`, `next/font` or `next/dynamic`, they can
be mounted unchanged from a Vite desktop entry. The one exception is the app shell inside
`app/page.tsx`, which is a default-exported Next page and must be extracted into a plain
component before a second entry can render it.

## 11. Components that need a platform adapter

| Area | Why |
| --- | --- |
| Five API routes | Next server endpoints; absent in a packaged desktop app |
| `lib/supabase/*` | Browser client is fine, but reads `process.env.NEXT_PUBLIC_*` inlined at build; must be verified under Vite |
| `localStorage`, IndexedDB, session | Work in WebView2, but the blueprint requires OS credential store + SQLCipher |
| `lib/auth.ts` session | Plain localStorage; needs a native session |
| CSV download | Anchor download; a desktop shell needs a save dialog |
| Clipboard | `navigator.clipboard` may prompt; native clipboard is safer |
| External image fetches | Proxied server-side for CORS; a desktop shell needs a Rust fetch or the hosted proxy |
| Product hash routing | Works in WebView, but desktop deep links need explicit handling |
| Copilot | Server-side OpenAI key cannot ship in a desktop bundle; needs hosted API or Rust |

## 12. Existing security problems that must be fixed

1. **Frontend-only authorization.** `currentRole` is React state; `handleApprove`/
   `handleReject` in `app/page.tsx` apply financial changes with no server check. Anyone
   who can run the frontend can approve.
2. **Offline login bypass.** `components/LoginView.tsx` + `handleOffline` in
   `app/page.tsx` grants Administrator with every module without a credential check. This
   must not exist in a packaged desktop build.
3. **Unauthenticated AI spend.** `POST /api/copilot` has no auth or rate limit, so any
   visitor can spend the owner's `OPENAI_API_KEY` credits.
4. **Single public workspace.** The sync uses one public workspace slug (`al-madina`)
   with read-all RLS on `itemmaster`; there is no tenant, branch, membership or device
   scoping.
5. **No device identity or enrollment.** Sync authorization rests on the publishable key
   alone.
6. **Session token in plain localStorage.** Not in the OS credential store; no
   encryption at rest.
7. **No security headers or CSP** in `next.config.ts`.
8. **Password policy split.** Cloud auth uses bcrypt in Postgres; the desktop blueprint
   requires Argon2id local hashes.
9. **Temporary passwords are displayed and mailed manually** (no SMTP); the value must
   never be logged.
10. **Public catalogue exposure.** `202612010001_itemmaster_read.sql` grants anon SELECT
    on the full item master. Confirm that is intended before real commercial data.

## 13. Recommended desktop frontend build strategy

**Option A — shared UI plus a separate Vite desktop entry.** Reasons:

- Reusable code has zero Next runtime imports (verified), so a Vite entry can mount the
  module components and the shared kit directly.
- The five API routes are the only Next server surface. Static export (Option B) does not
  remove that work — it only forbids the routes — so Option A is strictly less risky.
- `next.config.ts` relies on `outputFileTracingIncludes` for `/api/setup-sql`, which
  static export cannot provide.
- `app/page.tsx` is entirely client-side, so extracting the shell is a mechanical move,
  not a rewrite.

Plan: extract the shell from `app/page.tsx` into `components/StoxApp.tsx` with
platform-adapter props; keep `app/page.tsx` as a thin Next wrapper; add a `desktop/`
Vite entry rendering the same shell; share Tailwind 4 + HeroUI styles.

## 14. Risks and open questions

- **Toolchain blocker:** no Rust and no MSVC build tools, so Tauri cannot be built or
  verified yet. WebView2 is present. VS Build Tools need administrator approval.
- **Node parity:** this machine runs Node 26 while the project pins Node 22; use Node 22
  for desktop builds.
- **Framework compatibility:** Tauri 2 + React 19 + HeroUI v3 + Tailwind 4 must be
  verified in the desktop entry.
- **Catalogue scale:** 300k+ rows must stream from SQLite/paged reads, never into React
  state (the web UI already virtualises and caps localStorage at 20,000).
- **Offline policy:** what a not-yet-enrolled device may do offline is undefined.
- **Tenancy:** public single workspace versus tenant/branch model must be decided before
  commercial data.
- **AI key:** the Copilot must call a hosted API or receive a scoped token; the OpenAI key
  must never enter the desktop bundle.
- **Migration ownership:** the SQL migrations are applied manually; a desktop installer
  needs a defined local migration path.
