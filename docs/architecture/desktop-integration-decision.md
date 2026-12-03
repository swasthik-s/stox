# STOX Desktop — frontend integration decision

Status: accepted for Phase 1. Date: 2026-12-02.
Companion documents: `existing-web-ui-audit.md`, `STOX_Desktop_Complete_Build_Blueprint.md`.

## Decision

Use **Option A — one shared UI, two entries**: keep the existing Next.js web application
as-is and add a separate **Tauri 2 desktop shell** whose frontend entry is a lightweight
Vite + React build that mounts the same components, types and domain modules.

Option B (Next.js static export) is rejected for now.

## Why

1. Reusable code contains **no Next.js runtime imports**. A code search for
   `next/link`, `next/image`, `next/navigation`, `next/router`, `next/headers`,
   `next/font` and `next/dynamic` across `app/`, `components/` and `lib/` returned no
   matches. Module components, `components/ui/*` and the `lib/*` domain code are plain
   React/TypeScript and can be mounted by a Vite entry.
2. The **only** server-dependent surface is five API routes. Static export does not
   replace that surface — it only makes it impossible — so Option B would require the same
   hosted replacements *plus* removal of the routes, `next.config.ts`
   `outputFileTracingIncludes`, and any reliance on server env values.
3. `app/page.tsx` is 100% client-side (899 lines, `"use client"`), so extracting the
   shell is a mechanical move rather than a rewrite.
4. The current web build and Vercel deployment stay untouched, as the blueprint requires.

## What does not change

- `app/page.tsx` remains the web entry and keeps serving Vercel.
- No module, role, search, theme, persistence or navigation behaviour is rewritten.
- No Supabase schema change in Phase 1.
- No Rust implementation of auth, local database, sync, printers, scales or iTrade.

## Phase 1 scope

1. Extract the shell from `app/page.tsx` into `components/StoxApp.tsx` (no Next imports;
   platform services passed as props). `app/page.tsx` becomes a thin wrapper.
2. Add `src-tauri/` (Tauri 2), configured for Windows x64 first, with an NSIS installer.
3. Add one real Rust command, `get_app_info`, returning version, OS and architecture.
4. Add a typed TypeScript platform layer:
   `services/platform.ts`, `services/contracts/{app,items,printers,sync}.ts`,
   `services/web/*`, `services/desktop/*`, plus `PlatformCapabilities` (capabilities are
   UI feature flags, never authorization).
5. Add a `desktop/` Vite entry that renders `StoxApp` and resolves the desktop adapter.
   API-route-backed features report honest capability states (hosted API or unavailable)
   rather than silently failing.
6. Document scripts: `desktop:dev`, `desktop:build`, `desktop:check`.

## Deliberately out of scope for Phase 1

- Local user accounts, Argon2id hashes, SQLCipher database, backups.
- Supabase schema changes, tenant/branch model, RLS redesign.
- Device key pairs, enrollment, approval, revocation.
- Sync outbox, conflict resolution, Sync Center.
- Printers, ZPL rendering, label printing, scales, iTrade.
- Removing the offline-login bypass (it must be removed before any packaged desktop
  release, and is tracked as a release blocker).

## Prerequisites (blocking)

- **Rust toolchain** (`rustup`, `cargo`) — not installed on the build machine.
- **MSVC build tools** (Visual Studio Build Tools with the C++ workload) — not installed;
  requires administrator approval.
- **WebView2** — present (`158.0.4370.45`), no action needed.
- **Node 22** for build parity — the machine currently runs Node 26 (project pins
  `>=22 <23`).

Until Rust and MSVC are installed, `src-tauri` cannot be compiled, so the Phase 1 gate
(desktop dev build, production build, installer artifact, production app starting
without a local Next server) cannot be met or claimed.

## Phase 1 exit criteria

1. `npm run check` and `npm run build` still pass for the web app, and Vercel deployment
   is unaffected.
2. `desktop:dev` opens a Tauri window rendering the existing UI.
3. `get_app_info` returns real version/OS/architecture values.
4. A production desktop build opens from packaged assets **without** a local Next.js server.
5. An NSIS installer artifact exists.
6. The desktop adapter reports honest capabilities, and no privileged environment
   variable is exposed to frontend code.

## Consequences

- Two entries share one UI codebase; divergence risk is contained by keeping the shared
  shell free of platform calls.
- API-route-backed features (Copilot, image search/lookup) are degraded in desktop until
  a hosted API or Rust command is provided in a later phase. This must be visible in the
  UI, not hidden.
- The web app keeps its localStorage/IndexedDB persistence until Phase 2 introduces the
  local database.
- Security blockers in the audit (§12) remain open and are release gates for the packaged
  desktop application.
