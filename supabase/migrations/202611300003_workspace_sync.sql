-- ============================================================================
-- STOX frontend <-> Supabase workspace sync
-- ============================================================================
-- Run this once in the Supabase SQL editor, or deploy it with `supabase db push`.
--
-- Design:
--   * The browser only ever holds the publishable (anon) key.
--   * Reads are allowed for workspaces marked `is_public = true`.
--   * Writes go through `stox_save_workspace(...)`, a SECURITY DEFINER function
--     that refuses every non-public workspace. Direct table writes are not
--     granted to anon/authenticated.
--   * The app calls the function with a full snapshot; the function reconciles
--     items, upserts approvals and appends audit events in one transaction.
--
-- This is a shared demo workspace. Do not store real commercial data until
-- Supabase Auth + row ownership policies replace the `is_public` flag.
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Workspace
-- ---------------------------------------------------------------------------
create table if not exists public.stox_workspaces (
  slug text primary key,
  name text not null,
  is_public boolean not null default false,
  is_demo boolean not null default false,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Items (typed search columns + lossless JSON payload)
-- ---------------------------------------------------------------------------
create table if not exists public.stox_items (
  workspace_slug text not null references public.stox_workspaces(slug) on delete cascade,
  id text not null,
  item_number text,
  barcode text not null default '',
  name text not null,
  brand text,
  category text not null default '',
  base_unit text,
  stock numeric(20,6),
  cost numeric(20,6),
  price numeric(20,6),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_slug, id)
);

create index if not exists stox_items_workspace_name_idx
  on public.stox_items (workspace_slug, name);
create index if not exists stox_items_workspace_barcode_idx
  on public.stox_items (workspace_slug, barcode);

-- ---------------------------------------------------------------------------
-- Approval requests
-- ---------------------------------------------------------------------------
create table if not exists public.stox_approvals (
  workspace_slug text not null references public.stox_workspaces(slug) on delete cascade,
  id text not null,
  action_type text not null default '',
  item_name text not null default '',
  previous_value text not null default '',
  new_value text not null default '',
  reason text not null default '',
  requested_by text not null default '',
  status text not null default 'Pending',
  client_time text,
  payload jsonb,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_slug, id)
);

create index if not exists stox_approvals_workspace_status_idx
  on public.stox_approvals (workspace_slug, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Audit trail (append-only from the client's point of view)
-- ---------------------------------------------------------------------------
create table if not exists public.stox_audit_events (
  workspace_slug text not null references public.stox_workspaces(slug) on delete cascade,
  id text not null,
  module text not null default '',
  user_role text not null default '',
  action text not null default '',
  item_name text not null default '',
  previous_value text,
  new_value text,
  reason text,
  approval_status text,
  client_time text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_slug, id)
);

create index if not exists stox_audit_workspace_created_idx
  on public.stox_audit_events (workspace_slug, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.stox_workspaces enable row level security;
alter table public.stox_items enable row level security;
alter table public.stox_approvals enable row level security;
alter table public.stox_audit_events enable row level security;

-- SECURITY DEFINER helper: returns whether a workspace is public without
-- exposing private workspace rows to the caller.
create or replace function public.stox_is_public_workspace(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select w.is_public from public.stox_workspaces w where w.slug = p_slug),
    false
  );
$$;

revoke all on function public.stox_is_public_workspace(text) from public;
grant execute on function public.stox_is_public_workspace(text) to anon, authenticated;

-- Read-only access for public workspaces.
drop policy if exists stox_workspaces_read_public on public.stox_workspaces;
create policy stox_workspaces_read_public on public.stox_workspaces
  for select to anon, authenticated
  using (is_public);

drop policy if exists stox_items_read_public on public.stox_items;
create policy stox_items_read_public on public.stox_items
  for select to anon, authenticated
  using (public.stox_is_public_workspace(workspace_slug));

drop policy if exists stox_approvals_read_public on public.stox_approvals;
create policy stox_approvals_read_public on public.stox_approvals
  for select to anon, authenticated
  using (public.stox_is_public_workspace(workspace_slug));

drop policy if exists stox_audit_read_public on public.stox_audit_events;
create policy stox_audit_read_public on public.stox_audit_events
  for select to anon, authenticated
  using (public.stox_is_public_workspace(workspace_slug));

-- Deliberately no INSERT/UPDATE/DELETE grants or policies for anon.
grant select on public.stox_workspaces to anon, authenticated;
grant select on public.stox_items to anon, authenticated;
grant select on public.stox_approvals to anon, authenticated;
grant select on public.stox_audit_events to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Atomic workspace save
-- ---------------------------------------------------------------------------
create or replace function public.stox_save_workspace(
  p_slug text,
  p_items jsonb default '[]'::jsonb,
  p_approvals jsonb default '[]'::jsonb,
  p_audit jsonb default '[]'::jsonb,
  p_is_demo boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_revision bigint;
begin
  if p_slug is null or btrim(p_slug) = '' then
    raise exception 'workspace slug is required' using errcode = '22023';
  end if;

  if not public.stox_is_public_workspace(p_slug) then
    raise exception 'workspace "%" is not public', p_slug using errcode = '42501';
  end if;

  if jsonb_typeof(p_items) <> 'array'
     or jsonb_typeof(p_approvals) <> 'array'
     or jsonb_typeof(p_audit) <> 'array' then
    raise exception 'p_items, p_approvals and p_audit must be JSON arrays'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_items) > 10000 then
    raise exception 'too many items in one sync (max 10000)' using errcode = '22023';
  end if;
  if jsonb_array_length(p_approvals) > 5000
     or jsonb_array_length(p_audit) > 5000 then
    raise exception 'too many approval/audit rows in one sync (max 5000 each)'
      using errcode = '22023';
  end if;

  -- Remove items that no longer exist locally.
  delete from public.stox_items i
  where i.workspace_slug = p_slug
    and not exists (
      select 1
      from jsonb_array_elements(p_items) as e
      where e->>'id' = i.id
    );

  insert into public.stox_items (
    workspace_slug, id, item_number, barcode, name, brand, category, base_unit,
    stock, cost, price, data, updated_at
  )
  select
    p_slug,
    e->>'id',
    nullif(e->>'itemNumber', ''),
    coalesce(e->>'barcode', ''),
    coalesce(nullif(e->>'name', ''), 'Unnamed item'),
    nullif(e->>'brand', ''),
    coalesce(e->>'category', ''),
    nullif(e->>'baseUnit', ''),
    nullif(e->>'stock', '')::numeric,
    nullif(e->>'cost', '')::numeric,
    nullif(e->>'price', '')::numeric,
    e,
    v_now
  from jsonb_array_elements(p_items) as e
  where coalesce(e->>'id', '') <> ''
  on conflict (workspace_slug, id) do update set
    item_number = excluded.item_number,
    barcode = excluded.barcode,
    name = excluded.name,
    brand = excluded.brand,
    category = excluded.category,
    base_unit = excluded.base_unit,
    stock = excluded.stock,
    cost = excluded.cost,
    price = excluded.price,
    data = excluded.data,
    updated_at = v_now;

  -- Approvals are a full local collection, so remove decisions that the
  -- client has cleared (for example when seeding a fresh demo workspace).
  delete from public.stox_approvals a
  where a.workspace_slug = p_slug
    and not exists (
      select 1
      from jsonb_array_elements(p_approvals) as e
      where e->>'id' = a.id
    );

  insert into public.stox_approvals (
    workspace_slug, id, action_type, item_name, previous_value, new_value,
    reason, requested_by, status, client_time, payload, data, created_at, updated_at
  )
  select
    p_slug,
    e->>'id',
    coalesce(e->>'actionType', ''),
    coalesce(e->>'itemName', ''),
    coalesce(e->>'previousValue', ''),
    coalesce(e->>'newValue', ''),
    coalesce(e->>'reason', ''),
    coalesce(e->>'requestedBy', ''),
    coalesce(e->>'status', 'Pending'),
    nullif(e->>'timestamp', ''),
    e->'payload',
    e,
    v_now,
    v_now
  from jsonb_array_elements(p_approvals) as e
  where coalesce(e->>'id', '') <> ''
  on conflict (workspace_slug, id) do update set
    action_type = excluded.action_type,
    item_name = excluded.item_name,
    previous_value = excluded.previous_value,
    new_value = excluded.new_value,
    reason = excluded.reason,
    requested_by = excluded.requested_by,
    status = excluded.status,
    client_time = excluded.client_time,
    payload = excluded.payload,
    data = excluded.data,
    updated_at = v_now;

  insert into public.stox_audit_events (
    workspace_slug, id, module, user_role, action, item_name,
    previous_value, new_value, reason, approval_status, client_time, data, created_at
  )
  select
    p_slug,
    e->>'id',
    coalesce(e->>'module', ''),
    coalesce(e->>'userRole', ''),
    coalesce(e->>'action', ''),
    coalesce(e->>'itemName', ''),
    nullif(e->>'previousValue', ''),
    nullif(e->>'newValue', ''),
    nullif(e->>'reason', ''),
    nullif(e->>'approvalStatus', ''),
    nullif(e->>'timestamp', ''),
    e,
    v_now
  from jsonb_array_elements(p_audit) as e
  where coalesce(e->>'id', '') <> ''
  on conflict (workspace_slug, id) do nothing;

  update public.stox_workspaces
  set is_demo = coalesce(p_is_demo, false),
      revision = revision + 1,
      updated_at = v_now
  where slug = p_slug
  returning revision into v_revision;

  if v_revision is null then
    raise exception 'workspace "%" does not exist', p_slug using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'slug', p_slug,
    'revision', v_revision,
    'updatedAt', v_now
  );
end;
$$;

revoke all on function public.stox_save_workspace(text, jsonb, jsonb, jsonb, boolean) from public;
grant execute on function public.stox_save_workspace(text, jsonb, jsonb, jsonb, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Seed the shared demo workspace used by the frontend
-- ---------------------------------------------------------------------------
insert into public.stox_workspaces (slug, name, is_public, is_demo)
values ('al-madina', 'Al Madina Retail Intelligence', true, false)
on conflict (slug) do update set
  name = excluded.name,
  is_public = true;

-- Make PostgREST pick up the new tables immediately.
notify pgrst, 'reload schema';

commit;
