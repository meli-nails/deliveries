-- Fix tenant integrity trigger handling for base tenant tables.
-- These tables only need the company existence and immutable tenant checks;
-- related-row consistency is validated in the specific child-table branches.
create or replace function private.enforce_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_table_name = 'companies' then
    if tg_op = 'UPDATE' and new.id is distinct from old.id then
      raise exception 'COMPANY_ID_IMMUTABLE';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then
    raise exception 'COMPANY_ID_IMMUTABLE';
  end if;

  if not exists (
    select 1 from public.companies c where c.id = new.company_id
  ) then
    raise exception 'COMPANY_NOT_FOUND';
  end if;

  case tg_table_name
    when 'branches' then null;
    when 'customers' then null;
    when 'products' then null;
    when 'drivers' then null;
    when 'customer_addresses' then
      if not exists (
        select 1 from public.customers c
        where c.id = new.customer_id and c.company_id = new.company_id
      ) then
        raise exception 'CUSTOMER_COMPANY_MISMATCH';
      end if;
    when 'orders' then
      if not exists (
        select 1 from public.branches b
        where b.id = new.branch_id and b.company_id = new.company_id
      ) then
        raise exception 'BRANCH_COMPANY_MISMATCH';
      end if;
      if new.customer_id is not null and not exists (
        select 1 from public.customers c
        where c.id = new.customer_id and c.company_id = new.company_id
      ) then
        raise exception 'CUSTOMER_COMPANY_MISMATCH';
      end if;
    when 'order_items' then
      if not exists (
        select 1 from public.orders o
        where o.id = new.order_id and o.company_id = new.company_id
      ) then
        raise exception 'ORDER_COMPANY_MISMATCH';
      end if;
      if new.product_id is not null and not exists (
        select 1 from public.products p
        where p.id = new.product_id and p.company_id = new.company_id
      ) then
        raise exception 'PRODUCT_COMPANY_MISMATCH';
      end if;
    when 'delivery_assignments' then
      if not exists (
        select 1 from public.orders o
        where o.id = new.order_id and o.company_id = new.company_id
      ) then
        raise exception 'ORDER_COMPANY_MISMATCH';
      end if;
      if not exists (
        select 1 from public.drivers d
        where d.id = new.driver_id and d.company_id = new.company_id
      ) then
        raise exception 'DRIVER_COMPANY_MISMATCH';
      end if;
    when 'driver_locations' then
      if not exists (
        select 1 from public.drivers d
        where d.id = new.driver_id and d.company_id = new.company_id
      ) then
        raise exception 'DRIVER_COMPANY_MISMATCH';
      end if;
      if new.order_id is not null and not exists (
        select 1 from public.orders o
        where o.id = new.order_id and o.company_id = new.company_id
      ) then
        raise exception 'ORDER_COMPANY_MISMATCH';
      end if;
    when 'delivery_events' then
      if not exists (
        select 1 from public.orders o
        where o.id = new.order_id and o.company_id = new.company_id
      ) then
        raise exception 'ORDER_COMPANY_MISMATCH';
      end if;
    when 'cash_movements' then
      if new.branch_id is not null and not exists (
        select 1 from public.branches b
        where b.id = new.branch_id and b.company_id = new.company_id
      ) then
        raise exception 'BRANCH_COMPANY_MISMATCH';
      end if;
      if new.order_id is not null and not exists (
        select 1 from public.orders o
        where o.id = new.order_id and o.company_id = new.company_id
      ) then
        raise exception 'ORDER_COMPANY_MISMATCH';
      end if;
      if new.driver_id is not null and not exists (
        select 1 from public.drivers d
        where d.id = new.driver_id and d.company_id = new.company_id
      ) then
        raise exception 'DRIVER_COMPANY_MISMATCH';
      end if;
    when 'driver_invites' then
      if not exists (
        select 1 from public.drivers d
        where d.id = new.driver_id and d.company_id = new.company_id
      ) then
        raise exception 'DRIVER_COMPANY_MISMATCH';
      end if;
    else
      raise exception 'UNHANDLED_TENANT_TABLE: %', tg_table_name;
  end case;

  return new;
end;
$function$;

revoke all on function private.enforce_tenant_integrity() from public, anon;
grant execute on function private.enforce_tenant_integrity() to authenticated;
