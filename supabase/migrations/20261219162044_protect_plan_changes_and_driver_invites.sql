-- Protect billing entitlements and keep invite tokens inaccessible to direct table queries.
create or replace function private.prevent_authenticated_plan_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if (select auth.uid()) is not null and new.plan_key is distinct from old.plan_key then
  raise exception 'PLAN_CHANGES_REQUIRE_BILLING_AUTHORITY';
 end if;
 return new;
end;
$$;
revoke all on function private.prevent_authenticated_plan_change() from public,anon;
grant execute on function private.prevent_authenticated_plan_change() to authenticated;
drop trigger if exists companies_plan_guard on public.companies;
create trigger companies_plan_guard before update on public.companies
for each row execute function private.prevent_authenticated_plan_change();

drop policy if exists driver_invites_deny_direct_access on public.driver_invites;
create policy driver_invites_deny_direct_access on public.driver_invites
for all to authenticated using(false) with check(false);

create or replace function public.driver_mark_arrived(p_order_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid();v_assignment public.delivery_assignments%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 select a.* into v_assignment
 from public.delivery_assignments a
 join public.drivers d on d.id=a.driver_id
 where a.order_id=p_order_id and d.user_id=v_user and a.status='on_the_way'
 order by a.assigned_at desc limit 1;
 if not found then raise exception 'ACTIVE_ASSIGNMENT_NOT_FOUND'; end if;
 if exists(select 1 from public.delivery_events e where e.order_id=p_order_id
   and e.event_type='arrived_at_customer' and e.metadata->>'assignment_id'=v_assignment.id::text) then return; end if;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description,metadata)
 values(v_assignment.company_id,p_order_id,v_user,'arrived_at_customer','El repartidor informó que llegó al domicilio',
   jsonb_build_object('assignment_id',v_assignment.id));
end;
$$;
revoke all on function public.driver_mark_arrived(uuid) from public,anon;
grant execute on function public.driver_mark_arrived(uuid) to authenticated;
