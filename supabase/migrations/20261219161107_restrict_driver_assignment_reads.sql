-- RLS correction: a driver can read only their own delivery assignments.
drop policy assignments_read_staff_or_driver on public.delivery_assignments;
create policy assignments_read_staff_or_driver on public.delivery_assignments for select to authenticated
using (
 (select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier']))
 or exists(select 1 from public.drivers d where d.id=delivery_assignments.driver_id and d.user_id=(select auth.uid()))
);
