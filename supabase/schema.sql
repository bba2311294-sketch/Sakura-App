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

-- Atomic server-side sale creation (validates math, prices, whole-number quantities, and owner role)
create or replace function public.create_sakura_sale(
  p_sale_date date,
  p_status text,
  p_discount_amount numeric,
  p_notes text,
  p_client_request_id text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_sale_id uuid;
  v_seq bigint;
  v_sale_number text;
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := round(coalesce(p_discount_amount, 0), 2);
  v_total numeric(12, 2);
  v_item jsonb;
  v_service_id uuid;
  v_service_name text;
  v_service_active boolean;
  v_unit_price numeric(12, 2);
  v_qty integer;
  v_line_total numeric(12, 2);
begin
  if not public.is_sakura_owner() then
    raise exception 'Authorised owner access required.';
  end if;

  if p_status not in ('Completed', 'Pending', 'Cancelled') then
    raise exception 'Invalid sale status.';
  end if;

  if v_discount < 0 then
    raise exception 'Discount cannot be negative.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Each sale must include at least one design service.';
  end if;

  if p_client_request_id is not null and trim(p_client_request_id) <> '' then
    select id into v_existing_id
    from public.sales
    where client_request_id = trim(p_client_request_id)
    limit 1;
    if v_existing_id is not null then
      return jsonb_build_object('sale_id', v_existing_id, 'duplicate', true);
    end if;
  end if;

  -- First pass: validate items & compute authoritative subtotal
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_service_id := (v_item->>'service_id')::uuid;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);
    if (v_item->>'quantity') is null or ((v_item->>'quantity')::numeric % 1) <> 0 then
      raise exception 'Quantity must be a positive whole number.';
    end if;
    v_qty := (v_item->>'quantity')::integer;

    if v_unit_price < 0 then
      raise exception 'Unit selling price cannot be negative.';
    end if;
    if v_qty < 1 then
      raise exception 'Quantity must be at least 1.';
    end if;

    select name, is_active into v_service_name, v_service_active
    from public.services
    where id = v_service_id;

    if v_service_name is null then
      raise exception 'Selected design service not found.';
    end if;
    if not v_service_active then
      raise exception 'Service "%" is inactive and cannot be added to a new sale.', v_service_name;
    end if;

    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := round(v_subtotal + v_line_total, 2);
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed the sale subtotal.';
  end if;

  v_total := round(v_subtotal - v_discount, 2);
  v_seq := nextval('public.sakura_sale_seq');
  v_sale_number := 'SAK-' || to_char(p_sale_date, 'YYYY') || '-' || lpad(v_seq::text, 4, '0');

  insert into public.sales (
    sale_number, sale_date, status, subtotal_amount, discount_amount, total_amount, notes, client_request_id
  )
  values (
    v_sale_number,
    p_sale_date,
    p_status,
    v_subtotal,
    v_discount,
    v_total,
    coalesce(left(trim(p_notes), 600), ''),
    nullif(trim(coalesce(p_client_request_id, '')), '')
  )
  returning id into v_sale_id;

  -- Second pass: insert line snapshots
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_service_id := (v_item->>'service_id')::uuid;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);
    v_qty := (v_item->>'quantity')::integer;
    select name into v_service_name from public.services where id = v_service_id;
    v_line_total := round(v_unit_price * v_qty, 2);

    insert into public.sale_items (
      sale_id, service_id, service_name_snapshot, unit_price, quantity, line_total
    )
    values (
      v_sale_id, v_service_id, v_service_name, v_unit_price, v_qty, v_line_total
    );
  end loop;

  return jsonb_build_object('sale_id', v_sale_id, 'duplicate', false);
end;
$$;

-- Atomic server-side sale update (preserves historical snapshots for existing lines)
create or replace function public.update_sakura_sale(
  p_sale_id uuid,
  p_sale_date date,
  p_status text,
  p_discount_amount numeric,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := round(coalesce(p_discount_amount, 0), 2);
  v_total numeric(12, 2);
  v_item jsonb;
  v_service_id uuid;
  v_service_name text;
  v_service_active boolean;
  v_old_snapshot text;
  v_unit_price numeric(12, 2);
  v_qty integer;
  v_line_total numeric(12, 2);
  v_old_snapshots jsonb := '{}'::jsonb;
begin
  if not public.is_sakura_owner() then
    raise exception 'Authorised owner access required.';
  end if;

  if not exists (select 1 from public.sales where id = p_sale_id) then
    raise exception 'Sale record not found.';
  end if;

  if p_status not in ('Completed', 'Pending', 'Cancelled') then
    raise exception 'Invalid sale status.';
  end if;

  if v_discount < 0 then
    raise exception 'Discount cannot be negative.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Each sale must include at least one design service.';
  end if;

  -- Capture existing service name snapshots before replacing items
  select coalesce(jsonb_object_agg(service_id::text, service_name_snapshot), '{}'::jsonb)
  into v_old_snapshots
  from public.sale_items
  where sale_id = p_sale_id;

  -- Validate and calculate subtotal
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_service_id := (v_item->>'service_id')::uuid;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);
    if (v_item->>'quantity') is null or ((v_item->>'quantity')::numeric % 1) <> 0 then
      raise exception 'Quantity must be a positive whole number.';
    end if;
    v_qty := (v_item->>'quantity')::integer;

    if v_unit_price < 0 then
      raise exception 'Unit selling price cannot be negative.';
    end if;
    if v_qty < 1 then
      raise exception 'Quantity must be at least 1.';
    end if;

    v_old_snapshot := v_old_snapshots->>v_service_id::text;
    select name, is_active into v_service_name, v_service_active
    from public.services
    where id = v_service_id;

    if v_old_snapshot is null and v_service_name is null then
      raise exception 'Selected design service not found.';
    end if;
    if v_old_snapshot is null and not v_service_active then
      raise exception 'Service "%" is inactive and cannot be newly added.', v_service_name;
    end if;

    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := round(v_subtotal + v_line_total, 2);
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed the sale subtotal.';
  end if;

  v_total := round(v_subtotal - v_discount, 2);

  update public.sales
  set
    sale_date = p_sale_date,
    status = p_status,
    subtotal_amount = v_subtotal,
    discount_amount = v_discount,
    total_amount = v_total,
    notes = coalesce(left(trim(p_notes), 600), '')
  where id = p_sale_id;

  delete from public.sale_items where sale_id = p_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_service_id := (v_item->>'service_id')::uuid;
    v_unit_price := round((v_item->>'unit_price')::numeric, 2);
    v_qty := (v_item->>'quantity')::integer;
    v_old_snapshot := v_old_snapshots->>v_service_id::text;
    if v_old_snapshot is not null then
      v_service_name := v_old_snapshot;
    else
      select name into v_service_name from public.services where id = v_service_id;
    end if;
    v_line_total := round(v_unit_price * v_qty, 2);

    insert into public.sale_items (
      sale_id, service_id, service_name_snapshot, unit_price, quantity, line_total
    )
    values (
      p_sale_id, v_service_id, v_service_name, v_unit_price, v_qty, v_line_total
    );
  end loop;

  return jsonb_build_object('sale_id', p_sale_id, 'ok', true);
end;
$$;

revoke all on function public.create_sakura_sale(date, text, numeric, text, text, jsonb) from public;
grant execute on function public.create_sakura_sale(date, text, numeric, text, text, jsonb) to authenticated;

revoke all on function public.update_sakura_sale(uuid, date, text, numeric, text, jsonb) from public;
grant execute on function public.update_sakura_sale(uuid, date, text, numeric, text, jsonb) to authenticated;

-- After creating your single owner user in Supabase Auth, register them once:
-- insert into public.owner_accounts (auth_user_id, email)
-- values ('<YOUR-SUPABASE-AUTH-USER-UUID>', 'owner@sakuradesign.pk');
