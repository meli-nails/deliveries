-- Delibery is a single complete service. Remove obsolete tier metadata and guard.
drop trigger if exists companies_plan_guard on public.companies;
drop function if exists private.prevent_authenticated_plan_change();
alter table public.companies drop column if exists plan_key;
