-- End-to-end RPC/security test for a local Supabase test database.
-- Run after migrations with a privileged test connection; all fixtures roll back.
begin;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'inventory-admin@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'store-one@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());

insert into public.stores(id, name, location) values
  ('20000000-0000-0000-0000-000000000001', 'Test Store One', 'Test'),
  ('20000000-0000-0000-0000-000000000002', 'Test Store Two', 'Test');
insert into public.products(id, name, sku) values ('30000000-0000-0000-0000-000000000001', 'Test Chana', 'TEST-CHANA');
insert into public.profiles(user_id, role, store_id, display_name) values
  ('10000000-0000-0000-0000-000000000001', 'admin', null, 'Test Admin'),
  ('10000000-0000-0000-0000-000000000002', 'store', '20000000-0000-0000-0000-000000000001', 'Test Store User');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select public.receive_godown_stock('30000000-0000-0000-0000-000000000001', 100, now(), 'seed', 'initial test stock', '40000000-0000-0000-0000-000000000001');
select public.transfer_godown_to_store('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 30, now(), null, null, '40000000-0000-0000-0000-000000000002');
select public.transfer_godown_to_store('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 20, now(), null, null, '40000000-0000-0000-0000-000000000003');
select public.transfer_between_stores('20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 5, now(), 'TR-TEST', null, '40000000-0000-0000-0000-000000000004');
select public.record_stock_out('30000000-0000-0000-0000-000000000001', 3, now(), 'sale', null, '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000005');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
do $$
do $$
begin
  begin
    perform public.receive_godown_stock('30000000-0000-0000-0000-000000000001', 100, now(), 'seed', 'duplicate request', '40000000-0000-0000-0000-000000000001');
    raise exception 'Duplicate request unexpectedly succeeded';
  exception when unique_violation then null;
  end;
end $$;
  begin
    perform public.transfer_between_stores('20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 1, now(), null, null, '40000000-0000-0000-0000-000000000006');
    raise exception 'Store user unexpectedly initiated a transfer';
  exception when others then
    if sqlerrm = 'Store user unexpectedly initiated a transfer' or sqlerrm <> 'Administrator access required' then raise; end if;
  end;
  begin
    perform public.record_stock_out('30000000-0000-0000-0000-000000000001', 1, now(), null, null, '20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000007');
    raise exception 'Store user unexpectedly recorded stock-out for another store';
  exception when others then
    if sqlerrm = 'Store user unexpectedly recorded stock-out for another store' or sqlerrm not like 'Store users can only record stock-out%' then raise; end if;
  end;
  if exists (select 1 from public.store_inventory where store_id = '20000000-0000-0000-0000-000000000002') then
    raise exception 'Store user can read another store inventory';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
do $$
begin
  if (select quantity_kg from public.godown_inventory where product_id = '30000000-0000-0000-0000-000000000001') <> 50 then raise exception 'Expected godown 50 kg'; end if;
  if (select quantity_kg from public.store_inventory where store_id = '20000000-0000-0000-0000-000000000001' and product_id = '30000000-0000-0000-0000-000000000001') <> 22 then raise exception 'Expected Store One 22 kg'; end if;
  if (select quantity_kg from public.store_inventory where store_id = '20000000-0000-0000-0000-000000000002' and product_id = '30000000-0000-0000-0000-000000000001') <> 25 then raise exception 'Expected Store Two 25 kg'; end if;
  if (select sum(quantity_kg) from public.godown_inventory where product_id = '30000000-0000-0000-0000-000000000001')
     + (select sum(quantity_kg) from public.store_inventory where product_id = '30000000-0000-0000-0000-000000000001') <> 97 then raise exception 'Expected 97 kg remaining'; end if;
  if (select count(*) from public.inventory_transactions where request_id between '40000000-0000-0000-0000-000000000001' and '40000000-0000-0000-0000-000000000005') <> 5 then raise exception 'Expected all five ledger entries'; end if;
end $$;

rollback;
