-- Repair grants for projects where 202612220001_inventory.sql was already run
-- before the authenticated SELECT grants were moved after REVOKE ALL.
revoke all on public.godown_inventory, public.store_inventory, public.inventory_transactions from anon, authenticated;

grant select on public.godown_inventory, public.store_inventory, public.inventory_transactions to authenticated;
