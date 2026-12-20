-- Sakura Design Agency — Supabase PostgreSQL Free Schema
-- Location: Karachi, Pakistan | Currency: PKR | Timezone: Asia/Karachi
-- Run this script in Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Owner Accounts (single-owner access control)
create table if not exists public.owner_accounts (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null default 'owner' check (role = 'owner'),
  created_at timestamptz not null default timezone('Asia/Karachi', now())
);

-- Helper function: true only when the caller is the authorised owner
create or replace function public.is_sakura_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.owner_accounts
    where auth_user_id = auth.uid()
      and role = 'owner'
  );
$$;

-- 2. Design Services Catalogue
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 500),
  current_price numeric(12, 2) not null check (current_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('Asia/Karachi', now()),
  updated_at timestamptz not null default timezone('Asia/Karachi', now())
);

create unique index if not exists idx_services_name_lower
  on public.services (lower(trim(name)));

-- 3. Sales Transactions
create sequence if not exists public.sakura_sale_seq start 1;

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_number text not null unique,
  sale_date date not null default (timezone('Asia/Karachi', now()))::date,
  status text not null default 'Completed' check (status in ('Completed', 'Pending', 'Cancelled')),
  subtotal_amount numeric(12, 2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  notes text not null default '' check (char_length(notes) <= 600),
  client_request_id text unique,
  created_at timestamptz not null default timezone('Asia/Karachi', now()),
  updated_at timestamptz not null default timezone('Asia/Karachi', now()),
  constraint chk_discount_le_subtotal check (discount_amount <= subtotal_amount),
  constraint chk_total_math check (total_amount = round(subtotal_amount - discount_amount, 2))
);

create index if not exists idx_sales_date on public.sales (sale_date desc);
create index if not exists idx_sales_status on public.sales (status);

-- 4. Sale Line Items (preserves historical name & selling price snapshots)
create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  service_name_snapshot text not null check (char_length(trim(service_name_snapshot)) >= 1),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity >= 1),
  line_total numeric(12, 2) not null check (line_total >= 0),
  constraint chk_line_total_math check (line_total = round(unit_price * quantity, 2))
);

create index if not exists idx_sale_items_sale_id on public.sale_items (sale_id);
create index if not exists idx_sale_items_service_id on public.sale_items (service_id);

-- Automatic updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('Asia/Karachi', now());
  return new;
end;
$$;

drop trigger if exists trg_services_updated_at on public.services;
create trigger trg_services_updated_at
  before update on public.services
  for each row execute function public.set_updated_at();

drop trigger if exists trg_sales_updated_at on public.sales;
create trigger trg_sales_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

-- Row Level Security (strictly owner-only)
alter table public.owner_accounts enable row level security;
alter table public.services enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

create policy "Owner can view own account"
  on public.owner_accounts for select
  using (auth.uid() = auth_user_id);

create policy "Owner manages services"
  on public.services for all
  using (public.is_sakura_owner())
  with check (public.is_sakura_owner());

create policy "Owner manages sales"
  on public.sales for all
  using (public.is_sakura_owner())
  with check (public.is_sakura_owner());

create policy "Owner manages sale items"
  on public.sale_items for all
  using (public.is_sakura_owner())
  with check (public.is_sakura_owner());

-- Reporting view (completed sales only)
create or replace view public.completed_sales_summary as
select
  s.sale_date,
  count(distinct s.id) as completed_sales,
  coalesce(sum(s.total_amount), 0)::numeric(12, 2) as total_revenue_pkr
from public.sales s
where s.status = 'Completed'
group by s.sale_date
order by s.sale_date desc;

-- After creating your single owner user in Supabase Auth, register them once:
-- insert into public.owner_accounts (auth_user_id, email)
-- values ('<YOUR-SUPABASE-AUTH-USER-UUID>', 'owner@sakuradesign.pk');
