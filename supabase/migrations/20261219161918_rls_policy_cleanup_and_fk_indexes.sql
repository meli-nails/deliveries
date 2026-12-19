-- Remove duplicate permissive SELECT policies and add missing FK indexes.
drop policy customers_write_staff on public.customers;
drop policy customer_addresses_write_staff on public.customer_addresses;
drop policy branches_manage_admin on public.branches;
create policy branches_insert_admin on public.branches for insert to authenticated with check((select private.has_company_role(company_id,array['owner','admin','manager'])));
create policy branches_update_admin on public.branches for update to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager']))) with check((select private.has_company_role(company_id,array['owner','admin','manager'])));
create policy branches_delete_admin on public.branches for delete to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager'])));
drop policy products_manage_staff on public.products;
create policy products_insert_staff on public.products for insert to authenticated with check((select private.has_company_role(company_id,array['owner','admin','manager','operator'])));
create policy products_update_staff on public.products for update to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','operator'])));
create policy products_delete_staff on public.products for delete to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator'])));
drop policy drivers_manage_admin_dispatch on public.drivers;
create policy drivers_insert_admin_dispatch on public.drivers for insert to authenticated with check((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher'])));
create policy drivers_update_admin_dispatch on public.drivers for update to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher'])));
create policy drivers_delete_admin_dispatch on public.drivers for delete to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher'])));
drop policy locations_read_staff on public.driver_locations;
drop policy locations_read_driver_own on public.driver_locations;
create policy locations_read_staff_or_driver on public.driver_locations for select to authenticated using(
 (select private.has_company_role(company_id,array['owner','admin','manager','dispatcher']))
 or exists(select 1 from public.drivers d where d.id=driver_locations.driver_id and d.user_id=(select auth.uid()))
);
create index if not exists cash_movements_branch_id_idx on public.cash_movements(branch_id);
create index if not exists cash_movements_created_by_idx on public.cash_movements(created_by);
create index if not exists cash_movements_driver_id_idx on public.cash_movements(driver_id);
create index if not exists cash_movements_order_id_idx on public.cash_movements(order_id);
create index if not exists customer_addresses_customer_id_idx on public.customer_addresses(customer_id);
create index if not exists delivery_assignments_assigned_by_idx on public.delivery_assignments(assigned_by);
create index if not exists delivery_assignments_driver_id_idx on public.delivery_assignments(driver_id);
create index if not exists delivery_assignments_order_id_idx on public.delivery_assignments(order_id);
create index if not exists delivery_events_actor_user_id_idx on public.delivery_events(actor_user_id);
create index if not exists delivery_events_order_id_idx on public.delivery_events(order_id);
create index if not exists driver_invites_company_id_idx on public.driver_invites(company_id);
create index if not exists driver_invites_created_by_idx on public.driver_invites(created_by);
create index if not exists driver_invites_driver_id_idx on public.driver_invites(driver_id);
create index if not exists driver_locations_driver_id_idx on public.driver_locations(driver_id);
create index if not exists driver_locations_order_id_idx on public.driver_locations(order_id);
create index if not exists order_items_order_id_idx on public.order_items(order_id);
create index if not exists order_items_product_id_idx on public.order_items(product_id);
create index if not exists orders_branch_id_idx on public.orders(branch_id);
create index if not exists orders_created_by_idx on public.orders(created_by);
create index if not exists orders_customer_id_idx on public.orders(customer_id);
