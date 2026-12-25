-- Run against the migrated Supabase test database as a privileged test role.
-- These assertions guard the browser-facing permission boundary; runtime RPC tests
-- with seeded auth.users/profiles should also be run before production release.
do $$
declare
  v_types text[];
begin
  if has_table_privilege('anon', 'public.stores', 'INSERT')
    or has_table_privilege('anon', 'public.products', 'INSERT') then
    raise exception 'Anonymous users must not create stores or products';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'stores' and policyname = 'admins manage stores' and qual ilike '%current_app_role%admin%')
    or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'products' and policyname = 'admins manage products' and qual ilike '%current_app_role%admin%') then
    raise exception 'Store and product creation must remain protected by administrator RLS policies';
  end if;
  if not has_table_privilege('authenticated', 'public.store_inventory', 'SELECT')
    or not has_table_privilege('authenticated', 'public.inventory_transactions', 'SELECT') then
    raise exception 'Authenticated users need SELECT grants; row visibility is restricted separately by RLS';
  end if;
  if has_table_privilege('authenticated', 'public.store_inventory', 'INSERT')
    or has_table_privilege('authenticated', 'public.store_inventory', 'UPDATE')
    or has_table_privilege('authenticated', 'public.store_inventory', 'DELETE')
    or has_table_privilege('authenticated', 'public.godown_inventory', 'INSERT')
    or has_table_privilege('authenticated', 'public.godown_inventory', 'UPDATE')
    or has_table_privilege('authenticated', 'public.godown_inventory', 'DELETE')
    or has_table_privilege('authenticated', 'public.inventory_transactions', 'INSERT') then
    raise exception 'Browser roles must not write balances or the transaction ledger';
  end if;
  if has_table_privilege('authenticated', 'public.inventory_transactions', 'UPDATE')
    or has_table_privilege('authenticated', 'public.inventory_transactions', 'DELETE')
    or has_table_privilege('authenticated', 'public.profiles', 'UPDATE') then
    raise exception 'Browser roles must not rewrite history or self-assign permissions';
  end if;
  if not has_function_privilege('authenticated', 'public.record_stock_out(uuid,numeric,timestamp with time zone,text,text,uuid,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.transfer_between_stores(uuid,uuid,uuid,numeric,timestamp with time zone,text,text,uuid)', 'EXECUTE') then
    raise exception 'Authenticated RPC grants are missing';
  end if;
  if has_function_privilege('anon', 'public.transfer_between_stores(uuid,uuid,uuid,numeric,timestamp with time zone,text,text,uuid)', 'EXECUTE') then
    raise exception 'Anonymous users must not execute stock-transfer RPCs';
  end if;
  select array_agg(e.enumlabel order by e.enumsortorder) into v_types
  from pg_enum e join pg_type t on t.oid = e.enumtypid
  join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' and t.typname = 'inventory_transaction_type';
  if v_types is distinct from array['INITIAL_STOCK','STOCK_IN','GODOWN_TO_STORE','STORE_TO_STORE','STOCK_OUT','STOCK_ADJUSTMENT','STOCK_RETURN'] then
    raise exception 'Inventory transaction type contract mismatch: %', v_types;
  end if;
end $$;
