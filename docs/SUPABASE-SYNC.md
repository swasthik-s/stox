# Supabase Cloud Sync

STOX can persist its workspace — items, approval requests and the audit trail —
to Supabase Postgres and restore it on any browser. The app still runs fully
offline/locally when Supabase is not configured.

## 1. Environment

Create `.env.local` from `.env.example`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
NEXT_PUBLIC_STOX_WORKSPACE=al-madina
```

Only the **publishable** (anon) key belongs here. It is safe to ship to the
browser because Row Level Security controls access. Never put a
`service_role`/secret key in a `NEXT_PUBLIC_*` variable.

Restart `npm run dev` after changing env values.

## 2. Apply the sync migration

Open **Administration → Supabase cloud sync → Copy setup SQL**, then run the
copied SQL in the [Supabase SQL editor](https://supabase.com/dashboard). Or run
the file directly:

```
supabase/migrations/202611300003_workspace_sync.sql
```

The migration:

- creates `stox_workspaces`, `stox_items`, `stox_approvals` and
  `stox_audit_events`;
- enables Row Level Security;
- grants read access only to public workspaces;
- creates `stox_save_workspace(...)`, a `SECURITY DEFINER` function that
  atomically reconciles a full workspace snapshot;
- seeds the `al-madina` workspace with `is_public = true`.

After running it, click **Retry** in the cloud card. The status chip in the top
bar should switch from `Sync error` to `Synced`.

The file is idempotent: re-running it replaces the RPC, policies and seed row
without deleting existing workspace data. Re-run it after pulling an updated
version of the app so database-side fixes are applied.

## 3. First sync

- **Pull cloud → local** loads the cloud approvals and audit trail into this
  browser. Catalogue rows always come from the live `itemmaster` store, never
  from `stox_items`, so a pull can never replace the live catalogue.
- **Push local → cloud** writes the current approvals and audit trail to
  Supabase.
- Any later edit auto-saves about 1.2 seconds after you stop typing.

## How it syncs

The frontend keeps the existing `Item`, `ApprovalRequest` and `AuditEntry`
models. On save it sends the whole workspace to `stox_save_workspace`:

| Table | Behaviour |
| --- | --- |
| `stox_items` | Full reconcile: upsert current items, delete items removed locally. Typed `barcode`, `name`, `category`, `stock`, `cost`, `price` columns + lossless `data jsonb`. |
| `stox_approvals` | Full reconcile: upsert current approvals by `id` and delete approvals cleared locally; status changes (Pending → Approved/Rejected) persist. |
| `stox_audit_events` | Append-only; the newest 200 events are loaded. |
| `stox_workspaces` | `revision` increments and `is_demo` updates on each save. |

The function runs in one transaction, so a failed save cannot leave a
half-written workspace.

## Reading the saved item master

`stox_items` holds whatever snapshot this app saved. The real catalogue lives in
`public.itemmaster`, which the app reads by itself on load (there is no manual
load button and no CSV import) in 1,000-row pages:

| Column read | Mapped to |
| --- | --- |
| `item_no` | `itemNumber` |
| `item_barcode` | `barcode` (kept as text, leading zeroes preserved) |
| `item_name` | `name` |
| `category`, `class` | `category` (class is the fallback) |
| `cost`, `wac`, `stock` | `cost`, `wac`, `stock` |
| `sales_inc_vat` | `price` (divided by 1.05, because the app prices ex-VAT) |
| `unit` | `baseUnit` (`CTN` → `BOX`, `EA` → `PCS`, …) |

`product_group` fills `brand` so the catalogue can be filtered; there is no
supplier column. The publishable key needs SELECT on the table —
apply `supabase/migrations/202612010001_itemmaster_read.sql` once, otherwise the
table returns zero rows to the browser (PostgREST answers `200` with `[]`, not an
error, so the app reports Row Level Security rather than an empty table).

A 305k-row master is read 1,000 rows per request, five requests at a time, and
stitched back together in `id` order.

### Live sync (Realtime + a 60-second pull)

Every module reads one shared catalogue store (`lib/catalogue-store.ts`), so a row
changed in Supabase appears in Overview, Item Master, Item Fixer, Repricer, Risk
Analyser, Order Creator, Promotion Hub, Reports, Approvals and AI Workspace at
once. The sync is silent — only the chip in the top bar reports its state:

1. **Realtime** — `postgres_changes` on `public.itemmaster`, applied per row.
   Run `supabase/migrations/202612020001_itemmaster_realtime.sql` once to add
   the table to the `supabase_realtime` publication. The app works without it.
2. **Pull every 60 seconds** — rows where `updated_at` is newer than the last
   cursor (inserts and updates alike). One empty request when nothing changed.
3. **Safety net** — an exact row-count probe every 10 minutes (a full silent
   reload when rows were deleted) and a full silent reload every 15 minutes.

Local edits made in the app survive incremental pulls, because a pull only
touches rows the server actually changed. The full reload is skipped while
un-saved local edits exist, so background sync never throws work away. Sync also
pauses in a hidden tab and catches up as soon as the tab is visible again.

## Security model

This is a **shared public demo workspace**:

- Read access: anyone with the project URL and publishable key can read workspaces
  where `is_public = true`.
- Write access: only through `stox_save_workspace`, which refuses non-public
  workspaces. Direct `INSERT`/`UPDATE`/`DELETE` grants are not given to
  `anon`/`authenticated`.
- There is no per-user isolation yet.

Do not put real commercial data in a public workspace. The next step is
Supabase Auth (email magic link or anonymous sessions) plus membership-scoped
RLS policies, replacing the `is_public` flag.

## Concurrency

Sync is last-write-wins per workspace. Two devices editing simultaneously will
keep the most recent full snapshot. The `revision` column makes it possible to
add optimistic concurrency later.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `the cloud tables are missing` / `PGRST205` | The migration has not been run. Use **Copy setup SQL** and run it in the SQL editor, then **Retry**. |
| `Workspace "al-madina" was not found` | The seed row is missing. Run the migration, or set `NEXT_PUBLIC_STOX_WORKSPACE` to an existing public slug. |
| `permission denied` / RLS error | The workspace is not public, the publishable key is wrong, or the migration was only partially applied. |
| Status stays `Local only` | Env vars are missing. Add them to `.env.local` and restart the dev server. |
| Changes do not appear on another device | Wait for the 1.2s auto-save window, then refresh the other browser. The status chip should read `Synced`. |
| `Could not copy setup SQL` | Copy `supabase/migrations/202611300003_workspace_sync.sql` manually. |

## Switching workspaces

Set `NEXT_PUBLIC_STOX_WORKSPACE` to another slug and seed it in
`stox_workspaces`:

```sql
insert into public.stox_workspaces (slug, name, is_public)
values ('my-workspace', 'My Workspace', true)
on conflict (slug) do update set is_public = true;
```

Restart the app after changing the env value.
