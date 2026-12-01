-- STOX Blueprint Phase 1-6 Schema Extension
-- Adds remaining core entities from blueprint.md Section 4:
-- item_images, suppliers, purchase_cost_history, stock_movements,
-- sales_transactions, competitors, competitor_prices, pricing_rules,
-- price_recommendations, purchase_orders, purchase_order_items,
-- promotions, promotion_items, risk_alerts, item_fix_findings, approvals.

create table public.item_images (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  image_url text not null,
  source text not null default 'manual',
  confidence numeric(5,2) check (confidence is null or (confidence >= 0 and confidence <= 100)),
  is_verified boolean not null default false,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  lead_time_days integer not null default 3 check (lead_time_days >= 0),
  default_moq numeric(20,6) not null default 1 check (default_moq > 0),
  contact_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (organization_id, id)
);

create table public.purchase_cost_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  supplier_id uuid,
  unit_cost numeric(20,6) not null check (unit_cost >= 0),
  wac_after numeric(20,6) check (wac_after is null or wac_after >= 0),
  quantity numeric(20,6) not null check (quantity > 0),
  recorded_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade,
  foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id) on delete set null
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  movement_type text not null check (movement_type in ('sale','purchase','adjustment','bundle_break','transfer','return')),
  quantity_delta numeric(20,6) not null,
  reference_id text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.sales_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  quantity numeric(20,6) not null,
  net_revenue numeric(20,6) not null,
  cogs numeric(20,6),
  sold_at timestamptz not null,
  import_job_id uuid references public.import_jobs(id) on delete set null,
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create index sales_transactions_lookup
  on public.sales_transactions(branch_id, product_id, sold_at desc);

create table public.competitors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

create table public.competitor_prices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  competitor_id uuid not null,
  product_id uuid not null,
  observed_price numeric(20,6) not null check (observed_price >= 0),
  observed_at timestamptz not null default now(),
  foreign key (organization_id, competitor_id)
    references public.competitors(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  scope_type text not null check (scope_type in ('global','category','product')),
  category_id uuid,
  product_id uuid,
  target_gp_pct numeric(5,2) not null check (target_gp_pct >= 0 and target_gp_pct < 100),
  min_gp_pct numeric(5,2) not null default 10 check (min_gp_pct >= 0 and min_gp_pct < 100),
  max_gp_pct numeric(5,2) check (max_gp_pct is null or (max_gp_pct >= 0 and max_gp_pct < 100)),
  rounding_rule text not null default '0.95' check (rounding_rule in ('none','0.25','0.50','0.95','0.99')),
  created_at timestamptz not null default now(),
  foreign key (organization_id, category_id)
    references public.categories(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.price_recommendations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  current_price numeric(20,6),
  recommended_price numeric(20,6) not null,
  expected_gp_pct numeric(5,2),
  competitor_gap numeric(20,6),
  explanation text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','applied')),
  created_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null,
  supplier_id uuid,
  po_number text not null,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','sent','received','cancelled')),
  total_cost numeric(20,6) not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id) on delete set null,
  unique (organization_id, po_number),
  unique (organization_id, id)
);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  purchase_order_id uuid not null,
  product_id uuid not null,
  quantity numeric(20,6) not null check (quantity > 0),
  unit_cost numeric(20,6) not null check (unit_cost >= 0),
  foreign key (organization_id, purchase_order_id)
    references public.purchase_orders(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  promo_type text not null check (promo_type in ('percent','fixed','buy_x_get_y','bundle','category','clearance','weekend')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','active','ended')),
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.promotion_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  promotion_id uuid not null,
  product_id uuid not null,
  promo_price numeric(20,6),
  buy_qty integer,
  get_qty integer,
  expected_lift_pct numeric(6,2) not null default 0,
  foreign key (organization_id, promotion_id)
    references public.promotions(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.risk_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  category text not null check (category in ('pricing','inventory','expiry_wastage','purchasing','sales')),
  severity text not null check (severity in ('Critical','High','Medium')),
  risk_type text not null,
  evidence text not null,
  financial_impact numeric(20,6),
  suggested_action text not null,
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  created_at timestamptz not null default now(),
  foreign key (organization_id, branch_id)
    references public.branches(organization_id, id) on delete cascade,
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.item_fix_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  finding_type text not null check (finding_type in ('duplicate','multi_barcode','unit_conversion','bundle_break','stock_relationship','data_quality')),
  evidence text not null,
  proposed_correction jsonb not null,
  status text not null default 'open' check (status in ('open','pending_approval','applied','dismissed')),
  created_at timestamptz not null default now(),
  foreign key (organization_id, product_id)
    references public.products(organization_id, id) on delete cascade
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  action_type text not null check (action_type in ('price_change','product_merge','barcode_change','stock_correction','bundle_break','po_submission','promotion_activation')),
  entity_type text not null,
  entity_id uuid,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.item_images enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchase_cost_history enable row level security;
alter table public.stock_movements enable row level security;
alter table public.sales_transactions enable row level security;
alter table public.competitors enable row level security;
alter table public.competitor_prices enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.price_recommendations enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.promotions enable row level security;
alter table public.promotion_items enable row level security;
alter table public.risk_alerts enable row level security;
alter table public.item_fix_findings enable row level security;
alter table public.approvals enable row level security;
