-- Tenant integrity and least privilege hardening.
create or replace function private.enforce_tenant_integrity()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if tg_table_name='companies' then
  if tg_op='UPDATE' and new.id is distinct from old.id then raise exception 'COMPANY_ID_IMMUTABLE'; end if;
  return new;
 end if;
 if tg_op='UPDATE' and new.company_id is distinct from old.company_id then raise exception 'COMPANY_ID_IMMUTABLE'; end if;
 case tg_table_name
  when 'customer_addresses' then
   if not exists(select 1 from public.customers c where c.id=new.customer_id and c.company_id=new.company_id) then raise exception 'CUSTOMER_COMPANY_MISMATCH'; end if;
  when 'orders' then
   if not exists(select 1 from public.branches b where b.id=new.branch_id and b.company_id=new.company_id) then raise exception 'BRANCH_COMPANY_MISMATCH'; end if;
   if new.customer_id is not null and not exists(select 1 from public.customers c where c.id=new.customer_id and c.company_id=new.company_id) then raise exception 'CUSTOMER_COMPANY_MISMATCH'; end if;
  when 'order_items' then
   if not exists(select 1 from public.orders o where o.id=new.order_id and o.company_id=new.company_id) then raise exception 'ORDER_COMPANY_MISMATCH'; end if;
   if new.product_id is not null and not exists(select 1 from public.products p where p.id=new.product_id and p.company_id=new.company_id) then raise exception 'PRODUCT_COMPANY_MISMATCH'; end if;
  when 'delivery_assignments' then
   if not exists(select 1 from public.orders o where o.id=new.order_id and o.company_id=new.company_id) then raise exception 'ORDER_COMPANY_MISMATCH'; end if;
   if not exists(select 1 from public.drivers d where d.id=new.driver_id and d.company_id=new.company_id) then raise exception 'DRIVER_COMPANY_MISMATCH'; end if;
  when 'driver_locations' then
   if not exists(select 1 from public.drivers d where d.id=new.driver_id and d.company_id=new.company_id) then raise exception 'DRIVER_COMPANY_MISMATCH'; end if;
   if new.order_id is not null and not exists(select 1 from public.orders o where o.id=new.order_id and o.company_id=new.company_id) then raise exception 'ORDER_COMPANY_MISMATCH'; end if;
  when 'delivery_events' then
   if not exists(select 1 from public.orders o where o.id=new.order_id and o.company_id=new.company_id) then raise exception 'ORDER_COMPANY_MISMATCH'; end if;
  when 'cash_movements' then
   if new.branch_id is not null and not exists(select 1 from public.branches b where b.id=new.branch_id and b.company_id=new.company_id) then raise exception 'BRANCH_COMPANY_MISMATCH'; end if;
   if new.order_id is not null and not exists(select 1 from public.orders o where o.id=new.order_id and o.company_id=new.company_id) then raise exception 'ORDER_COMPANY_MISMATCH'; end if;
   if new.driver_id is not null and not exists(select 1 from public.drivers d where d.id=new.driver_id and d.company_id=new.company_id) then raise exception 'DRIVER_COMPANY_MISMATCH'; end if;
  when 'driver_invites' then
   if not exists(select 1 from public.drivers d where d.id=new.driver_id and d.company_id=new.company_id) then raise exception 'DRIVER_COMPANY_MISMATCH'; end if;
 end case;
 return new;
end;
$$;
revoke all on function private.enforce_tenant_integrity() from public,anon;
grant execute on function private.enforce_tenant_integrity() to authenticated;
create trigger companies_tenant_integrity before update on public.companies for each row execute function private.enforce_tenant_integrity();
create trigger branches_tenant_integrity before insert or update on public.branches for each row execute function private.enforce_tenant_integrity();
create trigger customers_tenant_integrity before update on public.customers for each row execute function private.enforce_tenant_integrity();
create trigger customer_addresses_tenant_integrity before insert or update on public.customer_addresses for each row execute function private.enforce_tenant_integrity();
create trigger products_tenant_integrity before update on public.products for each row execute function private.enforce_tenant_integrity();
create trigger drivers_tenant_integrity before update on public.drivers for each row execute function private.enforce_tenant_integrity();
create trigger orders_tenant_integrity before insert or update on public.orders for each row execute function private.enforce_tenant_integrity();
create trigger order_items_tenant_integrity before insert or update on public.order_items for each row execute function private.enforce_tenant_integrity();
create trigger assignments_tenant_integrity before insert or update on public.delivery_assignments for each row execute function private.enforce_tenant_integrity();
create trigger driver_locations_tenant_integrity before insert or update on public.driver_locations for each row execute function private.enforce_tenant_integrity();
create trigger delivery_events_tenant_integrity before insert or update on public.delivery_events for each row execute function private.enforce_tenant_integrity();
create trigger cash_movements_tenant_integrity before insert or update on public.cash_movements for each row execute function private.enforce_tenant_integrity();
create trigger driver_invites_tenant_integrity before insert or update on public.driver_invites for each row execute function private.enforce_tenant_integrity();

drop policy assignments_read_staff_or_driver on public.delivery_assignments;
create policy assignments_read_staff_or_driver on public.delivery_assignments for select to authenticated
using (
 (select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier']))
 or exists(select 1 from public.drivers d where d.id=delivery_assignments.driver_id and d.user_id=(select auth.uid()))
);
drop policy customers_read_member on public.customers;
create policy customers_read_staff on public.customers for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])));
drop policy customer_addresses_read_member on public.customer_addresses;
create policy customer_addresses_read_staff on public.customer_addresses for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])));
drop policy memberships_read_related on public.company_memberships;
create policy memberships_read_related on public.company_memberships for select to authenticated
using(user_id=(select auth.uid()) or (select private.has_company_role(company_id,array['owner','admin','manager'])));
drop policy branches_read_member on public.branches;
create policy branches_read_member on public.branches for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])));
drop policy products_read_member on public.products;
create policy products_read_staff on public.products for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])));
drop policy drivers_read_member on public.drivers;
create policy drivers_read_staff_or_self on public.drivers for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher','cashier'])) or user_id=(select auth.uid()));
drop policy events_read_member on public.delivery_events;
create policy events_read_staff_or_driver on public.delivery_events for select to authenticated
using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])) or (select private.is_assigned_driver(order_id)));

drop policy cash_insert_finance on public.cash_movements;
create policy cash_insert_finance on public.cash_movements for insert to authenticated
with check(
 (select private.has_company_role(company_id,array['owner','admin','manager','cashier']))
 and created_by=(select auth.uid())
 and (branch_id is null or exists(select 1 from public.branches b where b.id=branch_id and b.company_id=cash_movements.company_id))
 and (order_id is null or exists(select 1 from public.orders o where o.id=order_id and o.company_id=cash_movements.company_id))
 and (driver_id is null or exists(select 1 from public.drivers d where d.id=driver_id and d.company_id=cash_movements.company_id))
);
revoke insert,update,delete on public.customers from authenticated;
revoke insert,update,delete on public.customer_addresses from authenticated;
revoke update on public.orders from authenticated;

create or replace function public.assign_driver(p_order_id uuid,p_driver_id uuid,p_notes text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_order public.orders%rowtype;v_driver public.drivers%rowtype;v_assignment uuid;v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if not found then raise exception 'ORDER_NOT_FOUND'; end if;
 if not private.has_company_role(v_order.company_id,array['owner','admin','manager','dispatcher']) then raise exception 'NOT_ALLOWED'; end if;
 if v_order.status not in ('ready','assigned') then raise exception 'ORDER_NOT_READY'; end if;
 select * into v_driver from public.drivers where id=p_driver_id and company_id=v_order.company_id for update;
 if not found then raise exception 'DRIVER_NOT_FOUND'; end if;
 if v_driver.status='offline' then raise exception 'DRIVER_OFFLINE'; end if;
 update public.delivery_assignments set status='cancelled',completed_at=now() where order_id=p_order_id and status in ('assigned','accepted','picked_up','on_the_way');
 update public.drivers d set status=case when exists(select 1 from public.delivery_assignments x where x.driver_id=d.id and x.status in ('assigned','accepted','picked_up','on_the_way')) then 'busy' else 'available' end,updated_at=now()
 where d.id in(select driver_id from public.delivery_assignments where order_id=p_order_id and status='cancelled');
 insert into public.delivery_assignments(company_id,order_id,driver_id,assigned_by,notes)
 values(v_order.company_id,p_order_id,p_driver_id,v_user,nullif(trim(coalesce(p_notes,'')),'')) returning id into v_assignment;
 update public.orders set status='assigned',updated_at=now() where id=p_order_id;
 update public.drivers set status='busy',updated_at=now() where id=p_driver_id;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description,metadata)
 values(v_order.company_id,p_order_id,v_user,'driver_assigned','Repartidor asignado',jsonb_build_object('driver_id',p_driver_id));
 return v_assignment;
end;
$$;
revoke all on function public.assign_driver(uuid,uuid,text) from public,anon;
grant execute on function public.assign_driver(uuid,uuid,text) to authenticated;
