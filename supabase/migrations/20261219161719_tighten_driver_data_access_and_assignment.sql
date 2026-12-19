-- Revoke broad assignment reads and maintain correct workload state on reassignment.
drop policy if exists assignments_read_staff_or_driver on public.delivery_assignments;
create policy assignments_read_staff_or_driver on public.delivery_assignments for select to authenticated
using (
 (select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier']))
 or exists(select 1 from public.drivers d where d.id=delivery_assignments.driver_id and d.user_id=(select auth.uid()))
);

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
 where d.id in (select driver_id from public.delivery_assignments where order_id=p_order_id and status='cancelled');
 insert into public.delivery_assignments(company_id,order_id,driver_id,assigned_by,notes) values(v_order.company_id,p_order_id,p_driver_id,v_user,nullif(trim(coalesce(p_notes,'')),'')) returning id into v_assignment;
 update public.orders set status='assigned',updated_at=now() where id=p_order_id;
 update public.drivers set status='busy',updated_at=now() where id=p_driver_id;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description,metadata) values(v_order.company_id,p_order_id,v_user,'driver_assigned','Repartidor asignado',jsonb_build_object('driver_id',p_driver_id));
 return v_assignment;
end;
$$;
revoke all on function public.assign_driver(uuid,uuid,text) from public,anon;
grant execute on function public.assign_driver(uuid,uuid,text) to authenticated;
