create extension if not exists pgcrypto;

do $$ begin
  create type public.app_role as enum ('admin', 'store');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inventory_transaction_type as enum (
    'INITIAL_STOCK', 'STOCK_IN', 'GODOWN_TO_STORE', 'STORE_TO_STORE',
    'STOCK_OUT', 'STOCK_ADJUSTMENT', 'STOCK_RETURN'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text not null unique,
  unit text not null default 'kg' check (unit = 'kg'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'store',
  store_id uuid references public.stores(id),
  display_name text not null default '',
  created_at timestamptz not null default now(),
  constraint profile_store_role_check check ((role = 'store' and store_id is not null) or (role = 'admin' and store_id is null))
);

create table if not exists public.godown_inventory (
  product_id uuid primary key references public.products(id),
  quantity_kg numeric(14,3) not null default 0 check (quantity_kg >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_inventory (
  store_id uuid not null references public.stores(id),
  product_id uuid not null references public.products(id),
  quantity_kg numeric(14,3) not null default 0 check (quantity_kg >= 0),
  updated_at timestamptz not null default now(),
  primary key (store_id, product_id)
);

create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid unique,
  transaction_type public.inventory_transaction_type not null,
  product_id uuid not null references public.products(id),
  quantity_kg numeric(14,3) not null check (quantity_kg > 0),
  source_store_id uuid references public.stores(id),
  destination_store_id uuid references public.stores(id),
  source_location text not null,
  destination_location text not null,
  actor_id uuid not null references auth.users(id),
  occurred_at timestamptz not null default now(),
  reference text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists inventory_transactions_occurred_at_idx on public.inventory_transactions (occurred_at desc);
create index if not exists inventory_transactions_source_store_idx on public.inventory_transactions (source_store_id, occurred_at desc);
create index if not exists inventory_transactions_destination_store_idx on public.inventory_transactions (destination_store_id, occurred_at desc);

create or replace function public.current_app_role()
returns public.app_role language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.user_id = (select auth.uid())
$$;

create or replace function public.current_store_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.store_id from public.profiles p where p.user_id = (select auth.uid())
$$;

alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.godown_inventory enable row level security;
alter table public.store_inventory enable row level security;
alter table public.inventory_transactions enable row level security;

create policy "authenticated users read active stores" on public.stores for select to authenticated using (active or public.current_app_role() = 'admin');
create policy "admins manage stores" on public.stores for all to authenticated using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
create policy "authenticated users read active products" on public.products for select to authenticated using (active or public.current_app_role() = 'admin');
create policy "admins manage products" on public.products for all to authenticated using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
create policy "users read own profile admins read all" on public.profiles for select to authenticated using (user_id = (select auth.uid()) or public.current_app_role() = 'admin');
create policy "admins manage profiles" on public.profiles for all to authenticated using (public.current_app_role() = 'admin') with check (public.current_app_role() = 'admin');
create policy "admins read godown" on public.godown_inventory for select to authenticated using (public.current_app_role() = 'admin');
create policy "read permitted store inventory" on public.store_inventory for select to authenticated using (public.current_app_role() = 'admin' or store_id = public.current_store_id());
create policy "read related transactions" on public.inventory_transactions for select to authenticated using (
  public.current_app_role() = 'admin'
  or source_store_id = public.current_store_id()
  or destination_store_id = public.current_store_id()
);

revoke all on public.godown_inventory, public.store_inventory, public.inventory_transactions from anon, authenticated;
grant select on public.stores, public.products, public.profiles, public.godown_inventory, public.store_inventory, public.inventory_transactions to authenticated;
grant insert, update, delete on public.stores, public.products to authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;

create or replace function public.admin_set_user_profile(
  p_user_id uuid, p_role public.app_role, p_store_id uuid, p_display_name text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
  if p_role = 'store' and (p_store_id is null or not exists (select 1 from public.stores where id = p_store_id and active)) then
    raise exception 'Store users must be assigned to an active store';
  end if;
  if p_role = 'admin' and p_store_id is not null then raise exception 'Administrators cannot have a store assignment'; end if;
  insert into public.profiles(user_id, role, store_id, display_name)
  values (p_user_id, p_role, p_store_id, coalesce(p_display_name, ''))
  on conflict (user_id) do update set role = excluded.role, store_id = excluded.store_id, display_name = excluded.display_name;
end $$;

create or replace function public.transfer_godown_to_store(
  p_store_id uuid, p_product_id uuid, p_quantity_kg numeric,
  p_occurred_at timestamptz default now(), p_reference text default null,
  p_notes text default null, p_request_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_tx uuid;
begin
  if v_actor is null or public.current_app_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
  if p_quantity_kg is null or p_quantity_kg <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  if not exists (select 1 from public.stores where id = p_store_id and active) then raise exception 'Destination store is inactive or missing'; end if;
  if not exists (select 1 from public.products where id = p_product_id and active) then raise exception 'Product is inactive or missing'; end if;
  insert into public.godown_inventory(product_id) values (p_product_id) on conflict (product_id) do nothing;
  insert into public.store_inventory(store_id, product_id) values (p_store_id, p_product_id) on conflict (store_id, product_id) do nothing;
  perform 1 from public.godown_inventory where product_id = p_product_id for update;
  if (select quantity_kg from public.godown_inventory where product_id = p_product_id) < p_quantity_kg then raise exception 'Insufficient godown stock'; end if;
  update public.godown_inventory set quantity_kg = quantity_kg - p_quantity_kg, updated_at = now() where product_id = p_product_id;
  update public.store_inventory set quantity_kg = quantity_kg + p_quantity_kg, updated_at = now() where store_id = p_store_id and product_id = p_product_id;
  insert into public.inventory_transactions(request_id, transaction_type, product_id, quantity_kg, destination_store_id, source_location, destination_location, actor_id, occurred_at, reference, notes)
  values (p_request_id, 'GODOWN_TO_STORE', p_product_id, p_quantity_kg, p_store_id, 'Main Godown', (select name from public.stores where id = p_store_id), v_actor, coalesce(p_occurred_at, now()), p_reference, p_notes) returning id into v_tx;
  return v_tx;
end $$;

create or replace function public.receive_godown_stock(
  p_product_id uuid, p_quantity_kg numeric, p_occurred_at timestamptz default now(),
  p_reference text default null, p_notes text default null,
  p_request_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_tx uuid;
begin
  if v_actor is null or public.current_app_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
  if p_quantity_kg is null or p_quantity_kg <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  if not exists (select 1 from public.products where id = p_product_id and active) then raise exception 'Product is inactive or missing'; end if;
  insert into public.godown_inventory(product_id) values (p_product_id) on conflict (product_id) do nothing;
  update public.godown_inventory set quantity_kg = quantity_kg + p_quantity_kg, updated_at = now() where product_id = p_product_id;
  insert into public.inventory_transactions(request_id, transaction_type, product_id, quantity_kg, source_location, destination_location, actor_id, occurred_at, reference, notes)
  values (p_request_id, 'STOCK_IN', p_product_id, p_quantity_kg, 'Supplier', 'Main Godown', v_actor, coalesce(p_occurred_at, now()), p_reference, p_notes) returning id into v_tx;
  return v_tx;
end $$;

create or replace function public.transfer_between_stores(
  p_source_store_id uuid, p_destination_store_id uuid, p_product_id uuid,
  p_quantity_kg numeric, p_occurred_at timestamptz default now(),
  p_reference text default null, p_notes text default null,
  p_request_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_tx uuid; v_store uuid;
begin
  if v_actor is null or public.current_app_role() is distinct from 'admin' then raise exception 'Administrator access required'; end if;
  if p_source_store_id = p_destination_store_id then raise exception 'Source and destination stores must differ'; end if;
  if p_quantity_kg is null or p_quantity_kg <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  if not exists (select 1 from public.stores where id = p_source_store_id and active)
    or not exists (select 1 from public.stores where id = p_destination_store_id and active) then raise exception 'Both stores must be active'; end if;
  if not exists (select 1 from public.products where id = p_product_id and active) then raise exception 'Product is inactive or missing'; end if;
  insert into public.store_inventory(store_id, product_id) values (p_source_store_id, p_product_id), (p_destination_store_id, p_product_id) on conflict (store_id, product_id) do nothing;
  for v_store in select x from unnest(array[p_source_store_id, p_destination_store_id]) as x order by x loop
    perform 1 from public.store_inventory where store_id = v_store and product_id = p_product_id for update;
  end loop;
  if (select quantity_kg from public.store_inventory where store_id = p_source_store_id and product_id = p_product_id) < p_quantity_kg then raise exception 'Insufficient source store stock'; end if;
  update public.store_inventory set quantity_kg = quantity_kg - p_quantity_kg, updated_at = now() where store_id = p_source_store_id and product_id = p_product_id;
  update public.store_inventory set quantity_kg = quantity_kg + p_quantity_kg, updated_at = now() where store_id = p_destination_store_id and product_id = p_product_id;
  insert into public.inventory_transactions(request_id, transaction_type, product_id, quantity_kg, source_store_id, destination_store_id, source_location, destination_location, actor_id, occurred_at, reference, notes)
  values (p_request_id, 'STORE_TO_STORE', p_product_id, p_quantity_kg, p_source_store_id, p_destination_store_id,
    (select name from public.stores where id = p_source_store_id), (select name from public.stores where id = p_destination_store_id),
    v_actor, coalesce(p_occurred_at, now()), p_reference, p_notes) returning id into v_tx;
  return v_tx;
end $$;

create or replace function public.record_stock_out(
  p_product_id uuid, p_quantity_kg numeric, p_occurred_at timestamptz default now(),
  p_reference text default null, p_notes text default null,
  p_store_id uuid default null, p_request_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_role public.app_role; v_store uuid; v_tx uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select role, store_id into v_role, v_store from public.profiles where user_id = v_actor;
  if v_role is null then raise exception 'User profile not found'; end if;
  if v_role = 'store' then
    if p_store_id is not null and p_store_id <> v_store then raise exception 'Store users can only record stock-out for their assigned store'; end if;
  else
    v_store := p_store_id;
  end if;
  if v_store is null then raise exception 'A store must be selected'; end if;
  if p_quantity_kg is null or p_quantity_kg <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  if not exists (select 1 from public.stores where id = v_store and active) then raise exception 'Store is inactive or missing'; end if;
  if not exists (select 1 from public.products where id = p_product_id and active) then raise exception 'Product is inactive or missing'; end if;
  insert into public.store_inventory(store_id, product_id) values (v_store, p_product_id) on conflict (store_id, product_id) do nothing;
  perform 1 from public.store_inventory where store_id = v_store and product_id = p_product_id for update;
  if (select quantity_kg from public.store_inventory where store_id = v_store and product_id = p_product_id) < p_quantity_kg then raise exception 'Stock-out exceeds available store stock'; end if;
  update public.store_inventory set quantity_kg = quantity_kg - p_quantity_kg, updated_at = now() where store_id = v_store and product_id = p_product_id;
  insert into public.inventory_transactions(request_id, transaction_type, product_id, quantity_kg, source_store_id, source_location, destination_location, actor_id, occurred_at, reference, notes)
  values (p_request_id, 'STOCK_OUT', p_product_id, p_quantity_kg, v_store, (select name from public.stores where id = v_store), 'Customer / Stock-out', v_actor, coalesce(p_occurred_at, now()), p_reference, p_notes) returning id into v_tx;
  return v_tx;
end $$;

revoke all on function public.transfer_godown_to_store(uuid, uuid, numeric, timestamptz, text, text, uuid) from public, anon;
revoke all on function public.receive_godown_stock(uuid, numeric, timestamptz, text, text, uuid) from public, anon;
revoke all on function public.transfer_between_stores(uuid, uuid, uuid, numeric, timestamptz, text, text, uuid) from public, anon;
revoke all on function public.record_stock_out(uuid, numeric, timestamptz, text, text, uuid, uuid) from public, anon;
revoke all on function public.admin_set_user_profile(uuid, public.app_role, uuid, text) from public, anon;
grant execute on function public.transfer_godown_to_store(uuid, uuid, numeric, timestamptz, text, text, uuid) to authenticated;
grant execute on function public.receive_godown_stock(uuid, numeric, timestamptz, text, text, uuid) to authenticated;
grant execute on function public.transfer_between_stores(uuid, uuid, uuid, numeric, timestamptz, text, text, uuid) to authenticated;
grant execute on function public.record_stock_out(uuid, numeric, timestamptz, text, text, uuid, uuid) to authenticated;
grant execute on function public.admin_set_user_profile(uuid, public.app_role, uuid, text) to authenticated;
