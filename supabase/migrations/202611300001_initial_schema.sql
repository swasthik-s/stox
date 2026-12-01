-- STOX initial PostgreSQL schema
-- Apply with Supabase CLI: supabase db push
-- All operational tables are tenant-scoped. Browser clients have no direct
-- table access by default; expose data through authenticated server/API routes.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, id)
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner','admin','manager','operator','viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  dimension text not null check (dimension in ('count','mass','volume','length','other')),
  decimal_places smallint not null default 3 check (decimal_places between 0 and 6),
  created_at timestamptz not null default now()
);

insert into public.units (code, name, dimension, decimal_places) values
  ('PCS', 'Piece', 'count', 0),
  ('KG', 'Kilogram', 'mass', 3),
  ('G', 'Gram', 'mass', 3),
  ('L', 'Litre', 'volume', 3),
  ('ML', 'Millilitre', 'volume', 0),
  ('M', 'Metre', 'length', 3),
  ('BOX', 'Box', 'count', 0),
  ('PACK', 'Pack', 'count', 0)
on conflict (code) do nothing;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  parent_id uuid references public.categories(id) on delete set null,
  code text,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  item_code text,
  name text not null,
  description text,
  category_id uuid references public.categories(id) on delete set null,
  base_unit_id uuid not null references public.units(id),
  brand text,
  is_active boolean not null default true,
  source_system text,
  source_item_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, item_code),
  unique (organization_id, source_system, source_item_id)
);

-- Each packaging level expresses how many base units it contains.
-- Example: one INNER = 6 PCS; one OUTER = 5 INNER = 30 PCS.
create table public.product_packaging (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  code text not null,
  name text not null,
  unit_id uuid not null references public.units(id),
  conversion_to_base numeric(20,6) not null check (conversion_to_base > 0),
  is_base boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade,
  unique (product_id, code),
  unique (organization_id, id)
);

create unique index product_packaging_one_base
  on public.product_packaging(product_id) where is_base;

-- Barcode values are TEXT by design: leading zeroes must never be lost.
create table public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  packaging_id uuid not null,
  barcode text not null check (length(trim(barcode)) > 0),
  barcode_type text not null default 'GTIN',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade,
  foreign key (organization_id, packaging_id)
    references public.product_packaging(organization_id, id) on delete cascade,
  unique (organization_id, barcode),
  unique (product_id, id)
);

create unique index product_barcodes_one_primary
  on public.product_barcodes(product_id) where is_primary;

-- Cost and selling price are branch-specific and expressed per base unit.
create table public.branch_product_data (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  unit_cost numeric(20,6),
  selling_price numeric(20,6),
  currency_code char(3) not null default 'AED',
  effective_at timestamptz not null default now(),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade,
  check (unit_cost is null or unit_cost >= 0),
  check (selling_price is null or selling_price >= 0),
  unique (branch_id, product_id)
);

-- Inventory is stored in the product's base unit, not the imported pack unit.
create table public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  quantity numeric(20,6) not null,
  as_of timestamptz not null,
  source text not null default 'import',
  import_job_id uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create index inventory_balances_latest
  on public.inventory_balances(branch_id, product_id, as_of desc);

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid,
  import_type text not null check (import_type in ('item_master','stock','price','sales','grn','other')),
  file_name text not null,
  file_hash text,
  status text not null default 'uploaded'
    check (status in ('uploaded','validating','validated','processing','completed','failed','cancelled')),
  total_rows integer not null default 0 check (total_rows >= 0),
  accepted_rows integer not null default 0 check (accepted_rows >= 0),
  rejected_rows integer not null default 0 check (rejected_rows >= 0),
  error_summary jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete set null
);

alter table public.inventory_balances
  add constraint inventory_balances_import_job_fk
  foreign key (import_job_id) references public.import_jobs(id) on delete set null;

create index import_jobs_org_created on public.import_jobs(organization_id, created_at desc);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  import_job_id uuid not null references public.import_jobs(id) on delete cascade,
  row_number integer not null check (row_number > 0),
  raw_data jsonb not null,
  normalized_data jsonb,
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','skipped')),
  errors jsonb not null default '[]'::jsonb,
  product_id uuid references public.products(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (import_job_id, row_number)
);

create index import_rows_job_status on public.import_rows(import_job_id, status);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index audit_events_org_created on public.audit_events(organization_id, created_at desc);

create trigger organizations_updated_at before update on public.organizations
for each row execute function public.set_updated_at();
create trigger branches_updated_at before update on public.branches
for each row execute function public.set_updated_at();
create trigger categories_updated_at before update on public.categories
for each row execute function public.set_updated_at();
create trigger products_updated_at before update on public.products
for each row execute function public.set_updated_at();
create trigger product_packaging_updated_at before update on public.product_packaging
for each row execute function public.set_updated_at();
create trigger branch_product_data_updated_at before update on public.branch_product_data
for each row execute function public.set_updated_at();

-- Secure-by-default: all tables are inaccessible to anon/authenticated browser
-- roles until explicit organization-scoped policies and API routes are added.
-- Supabase service_role (server-side only) bypasses RLS.
alter table public.organizations enable row level security;
alter table public.branches enable row level security;
alter table public.organization_members enable row level security;
alter table public.units enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_packaging enable row level security;
alter table public.product_barcodes enable row level security;
alter table public.branch_product_data enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.import_jobs enable row level security;
alter table public.import_rows enable row level security;
alter table public.audit_events enable row level security;

comment on table public.products is 'Canonical product identity; packaging and barcode variants are separate child records.';
comment on table public.product_barcodes is 'Barcode stored as text to preserve leading zeroes.';
comment on table public.product_packaging is 'Packaging hierarchy conversion factors expressed in product base units.';
comment on table public.branch_product_data is 'Branch-specific cost and selling price, normalized per base unit.';
comment on table public.inventory_balances is 'Append-only inventory snapshots; quantity is expressed in product base units.';
