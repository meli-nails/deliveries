-- Delibery core baseline — PostgreSQL 17 / Supabase
-- Applied to project obekufkflzexkijwxwgx (region sa-east-1).
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.companies (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(trim(name)) between 2 and 120),
 slug text not null unique,
 plan_key text not null default 'standard' check(plan_key in ('standard','advanced','enterprise')),
 timezone text not null default 'America/Argentina/Tucuman',
 currency text not null default 'ARS',
 phone text, email text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '', phone text, avatar_url text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.branches (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 name text not null, address text, locality text not null default 'San Miguel de Tucumán',
 latitude double precision, longitude double precision, is_active boolean not null default true, created_at timestamptz not null default now(),
 check((latitude is null and longitude is null) or (latitude between -90 and 90 and longitude between -180 and 180))
);
create index branches_company_idx on public.branches(company_id);
create table public.company_memberships (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','manager','operator','dispatcher','cashier','driver')),
 status text not null default 'active' check(status in ('active','invited','disabled')),
 created_at timestamptz not null default now(), unique(company_id,user_id)
);
create index memberships_user_idx on public.company_memberships(user_id,status,company_id);
create table public.customers (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 full_name text not null check(char_length(trim(full_name)) between 2 and 120), phone text not null, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(company_id,phone)
);
create index customers_company_name_idx on public.customers(company_id,full_name);
create table public.customer_addresses (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 customer_id uuid not null references public.customers(id) on delete cascade,
 label text not null default 'Casa', street text not null, street_number text, neighborhood text,
 locality text not null default 'San Miguel de Tucumán', references_text text,
 latitude double precision, longitude double precision, is_default boolean not null default false, created_at timestamptz not null default now(),
 check((latitude is null and longitude is null) or (latitude between -90 and 90 and longitude between -180 and 180))
);
create index customer_addresses_customer_idx on public.customer_addresses(company_id,customer_id);
create table public.products (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 name text not null check(char_length(trim(name)) between 2 and 140), description text, category text,
 price numeric(12,2) not null default 0 check(price>=0), image_url text, is_available boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index products_company_available_idx on public.products(company_id,is_available,name);
create table public.drivers (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 user_id uuid references auth.users(id) on delete set null,
 full_name text not null check(char_length(trim(full_name)) between 2 and 120), phone text not null,
 vehicle_type text not null default 'Moto', vehicle_description text,
 status text not null default 'available' check(status in ('available','busy','offline')), notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(company_id,phone), unique(user_id)
);
create index drivers_company_status_idx on public.drivers(company_id,status);
create table public.orders (
 id uuid primary key default gen_random_uuid(), order_number bigint generated always as identity unique,
 company_id uuid not null references public.companies(id) on delete cascade,
 branch_id uuid not null references public.branches(id), customer_id uuid references public.customers(id) on delete set null,
 customer_name text not null, customer_phone text not null, delivery_address text not null,
 neighborhood text, locality text not null default 'San Miguel de Tucumán', address_references text,
 latitude double precision, longitude double precision,
 source text not null default 'phone' check(source in ('phone','whatsapp','counter','web','other')),
 status text not null default 'received' check(status in ('received','preparing','ready','assigned','picked_up','on_the_way','delivered','failed','cancelled')),
 payment_method text not null default 'cash' check(payment_method in ('cash','transfer','card','online','other')),
 payment_status text not null default 'pending' check(payment_status in ('pending','paid','refunded')),
 subtotal numeric(12,2) not null default 0 check(subtotal>=0), delivery_fee numeric(12,2) not null default 0 check(delivery_fee>=0),
 discount numeric(12,2) not null default 0 check(discount>=0), total numeric(12,2) not null default 0 check(total>=0),
 notes text, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), delivered_at timestamptz,
 check((latitude is null and longitude is null) or (latitude between -90 and 90 and longitude between -180 and 180)),
 check(discount<=subtotal+delivery_fee)
);
create index orders_company_created_idx on public.orders(company_id,created_at desc);
create index orders_company_status_idx on public.orders(company_id,status,created_at desc);
create index orders_customer_idx on public.orders(company_id,customer_id,created_at desc);
create table public.order_items (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade, product_id uuid references public.products(id) on delete set null,
 product_name text not null, image_url text, quantity integer not null check(quantity between 1 and 99),
 unit_price numeric(12,2) not null check(unit_price>=0), line_total numeric(12,2) not null check(line_total>=0),
 notes text, created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items(company_id,order_id);
create table public.delivery_assignments (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade, driver_id uuid not null references public.drivers(id),
 assigned_by uuid references auth.users(id) on delete set null,
 status text not null default 'assigned' check(status in ('assigned','accepted','picked_up','on_the_way','delivered','failed','cancelled')),
 assigned_at timestamptz not null default now(), accepted_at timestamptz, picked_up_at timestamptz, completed_at timestamptz, notes text
);
create index assignments_order_idx on public.delivery_assignments(company_id,order_id,assigned_at desc);
create index assignments_driver_active_idx on public.delivery_assignments(company_id,driver_id,assigned_at desc)
 where status in ('assigned','accepted','picked_up','on_the_way');
create table public.driver_locations (
 id bigint generated always as identity primary key, company_id uuid not null references public.companies(id) on delete cascade,
 driver_id uuid not null references public.drivers(id) on delete cascade, order_id uuid references public.orders(id) on delete set null,
 latitude double precision not null check(latitude between -90 and 90), longitude double precision not null check(longitude between -180 and 180),
 accuracy double precision, heading double precision, speed double precision, recorded_at timestamptz not null default now()
);
create index driver_locations_latest_idx on public.driver_locations(company_id,driver_id,recorded_at desc);
create table public.delivery_events (
 id bigint generated always as identity primary key, company_id uuid not null references public.companies(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade, actor_user_id uuid references auth.users(id) on delete set null,
 event_type text not null, description text, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index delivery_events_order_idx on public.delivery_events(company_id,order_id,created_at desc);
create table public.cash_movements (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 branch_id uuid references public.branches(id) on delete set null, order_id uuid references public.orders(id) on delete set null,
 driver_id uuid references public.drivers(id) on delete set null,
 movement_type text not null check(movement_type in ('collection','payout','expense','adjustment')),
 amount numeric(12,2) not null check(amount>0), payment_method text not null default 'cash' check(payment_method in ('cash','transfer','card','other')),
 description text, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create index cash_movements_company_date_idx on public.cash_movements(company_id,created_at desc);
create table public.driver_invites (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 driver_id uuid not null references public.drivers(id) on delete cascade, token_hash text not null unique,
 expires_at timestamptz not null, used_at timestamptz, created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
alter table public.driver_invites enable row level security;

create or replace function private.is_company_member(p_company_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.company_memberships m where m.company_id=p_company_id and m.user_id=(select auth.uid()) and m.status='active');
$$;
create or replace function private.has_company_role(p_company_id uuid,p_roles text[]) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.company_memberships m where m.company_id=p_company_id and m.user_id=(select auth.uid()) and m.status='active' and m.role=any(p_roles));
$$;
create or replace function private.is_assigned_driver(p_order_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.delivery_assignments a join public.drivers d on d.id=a.driver_id
 where a.order_id=p_order_id and d.user_id=(select auth.uid()) and a.status in ('assigned','accepted','picked_up','on_the_way'));
$$;
revoke all on function private.is_company_member(uuid) from public,anon;
revoke all on function private.has_company_role(uuid,text[]) from public,anon;
revoke all on function private.is_assigned_driver(uuid) from public,anon;
grant execute on function private.is_company_member(uuid) to authenticated;
grant execute on function private.has_company_role(uuid,text[]) to authenticated;
grant execute on function private.is_assigned_driver(uuid) to authenticated;

create or replace function public.create_company(p_name text,p_full_name text,p_phone text default null)
 returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_company uuid; v_slug text;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 if char_length(trim(coalesce(p_name,''))) not between 2 and 120 then raise exception 'INVALID_COMPANY_NAME'; end if;
 if char_length(trim(coalesce(p_full_name,''))) not between 2 and 120 then raise exception 'INVALID_FULL_NAME'; end if;
 v_slug:=trim(both '-' from regexp_replace(lower(trim(p_name)),'[^a-z0-9]+','-','g'));
 if v_slug='' then v_slug:='restaurante'; end if;
 v_slug:=left(v_slug,42)||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,8);
 insert into public.companies(name,slug) values(trim(p_name),v_slug) returning id into v_company;
 insert into public.profiles(id,full_name,phone) values(v_user,trim(p_full_name),nullif(regexp_replace(coalesce(p_phone,''),'[^0-9+]','','g'),''))
 on conflict(id) do update set full_name=excluded.full_name,phone=coalesce(excluded.phone,public.profiles.phone),updated_at=now();
 insert into public.company_memberships(company_id,user_id,role) values(v_company,v_user,'owner');
 insert into public.branches(company_id,name,locality) values(v_company,'Casa Central','San Miguel de Tucumán');
 return v_company;
end;
$$;
revoke all on function public.create_company(text,text,text) from public,anon;
grant execute on function public.create_company(text,text,text) to authenticated;

create or replace function public.create_order(
 p_company_id uuid,p_branch_id uuid,p_customer_name text,p_customer_phone text,p_address text,p_neighborhood text,p_locality text,p_references text,
 p_latitude double precision,p_longitude double precision,p_source text,p_payment_method text,p_delivery_fee numeric,p_discount numeric,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_user uuid:=auth.uid();v_branch uuid;v_customer uuid;v_order uuid;v_phone text:=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g');
 v_item jsonb;v_product_id uuid;v_product_name text;v_image text;v_price numeric(12,2);v_qty integer;v_line numeric(12,2);v_subtotal numeric(12,2):=0;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 if not private.has_company_role(p_company_id,array['owner','admin','manager','operator','dispatcher']) then raise exception 'NOT_ALLOWED'; end if;
 if char_length(trim(coalesce(p_customer_name,''))) not between 2 and 120 then raise exception 'INVALID_CUSTOMER_NAME'; end if;
 if char_length(v_phone) not between 8 and 15 then raise exception 'INVALID_CUSTOMER_PHONE'; end if;
 if char_length(trim(coalesce(p_address,'')))<4 then raise exception 'INVALID_ADDRESS'; end if;
 if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180) then raise exception 'INVALID_COORDINATES'; end if;
 if p_latitude is null and p_longitude is not null then raise exception 'INVALID_COORDINATES'; end if;
 if p_source not in ('phone','whatsapp','counter','web','other') then raise exception 'INVALID_SOURCE'; end if;
 if p_payment_method not in ('cash','transfer','card','online','other') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
 if coalesce(p_delivery_fee,0)<0 or coalesce(p_discount,0)<0 then raise exception 'INVALID_AMOUNT'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'INVALID_ITEMS'; end if;
 select b.id into v_branch from public.branches b where b.id=p_branch_id and b.company_id=p_company_id and b.is_active;
 if v_branch is null then raise exception 'INVALID_BRANCH'; end if;
 insert into public.customers(company_id,full_name,phone) values(p_company_id,trim(p_customer_name),v_phone)
 on conflict(company_id,phone) do update set full_name=excluded.full_name,updated_at=now() returning id into v_customer;
 insert into public.customer_addresses(company_id,customer_id,street,neighborhood,locality,references_text,latitude,longitude,is_default)
 values(p_company_id,v_customer,trim(p_address),nullif(trim(coalesce(p_neighborhood,'')),''),coalesce(nullif(trim(p_locality),''),'San Miguel de Tucumán'),nullif(trim(coalesce(p_references,'')),''),p_latitude,p_longitude,false);
 insert into public.orders(company_id,branch_id,customer_id,customer_name,customer_phone,delivery_address,neighborhood,locality,address_references,latitude,longitude,source,payment_method,delivery_fee,discount,notes,created_by)
 values(p_company_id,v_branch,v_customer,trim(p_customer_name),v_phone,trim(p_address),nullif(trim(coalesce(p_neighborhood,'')),''),coalesce(nullif(trim(p_locality),''),'San Miguel de Tucumán'),nullif(trim(coalesce(p_references,'')),''),p_latitude,p_longitude,p_source,p_payment_method,coalesce(p_delivery_fee,0),coalesce(p_discount,0),nullif(trim(coalesce(p_notes,'')),''),v_user)
 returning id into v_order;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_product_id:=nullif(v_item->>'product_id','')::uuid;v_qty:=coalesce((v_item->>'quantity')::integer,1);
  if v_qty not between 1 and 99 then raise exception 'INVALID_QUANTITY'; end if;
  if v_product_id is not null then
   select p.name,p.image_url,p.price into v_product_name,v_image,v_price from public.products p where p.id=v_product_id and p.company_id=p_company_id and p.is_available;
   if not found then raise exception 'PRODUCT_NOT_AVAILABLE'; end if;
  else
   v_product_name:=trim(coalesce(v_item->>'name',''));v_image:=null;v_price:=coalesce((v_item->>'unit_price')::numeric,0);
   if char_length(v_product_name) not between 2 and 140 or v_price<0 then raise exception 'INVALID_CUSTOM_ITEM'; end if;
  end if;
  v_line:=v_price*v_qty;v_subtotal:=v_subtotal+v_line;
  insert into public.order_items(company_id,order_id,product_id,product_name,image_url,quantity,unit_price,line_total,notes)
  values(p_company_id,v_order,v_product_id,v_product_name,v_image,v_qty,v_price,v_line,nullif(trim(coalesce(v_item->>'notes','')),''));
 end loop;
 if coalesce(p_discount,0)>v_subtotal+coalesce(p_delivery_fee,0) then raise exception 'DISCOUNT_TOO_HIGH'; end if;
 update public.orders set subtotal=v_subtotal,total=v_subtotal+coalesce(p_delivery_fee,0)-coalesce(p_discount,0) where id=v_order;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description) values(p_company_id,v_order,v_user,'created','Pedido registrado');
 return v_order;
end;
$$;
revoke all on function public.create_order(uuid,uuid,text,text,text,text,text,text,double precision,double precision,text,text,numeric,numeric,text,jsonb) from public,anon;
grant execute on function public.create_order(uuid,uuid,text,text,text,text,text,text,double precision,double precision,text,text,numeric,numeric,text,jsonb) to authenticated;

create or replace function public.transition_order(p_order_id uuid,p_status text,p_notes text default null)
 returns void language plpgsql security definer set search_path='' as $$
declare v_order public.orders%rowtype;v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if not found then raise exception 'ORDER_NOT_FOUND'; end if;
 if not private.has_company_role(v_order.company_id,array['owner','admin','manager','operator','dispatcher']) then raise exception 'NOT_ALLOWED'; end if;
 if not ((v_order.status='received' and p_status in ('preparing','cancelled')) or (v_order.status='preparing' and p_status in ('ready','cancelled')) or (v_order.status='ready' and p_status='cancelled')) then raise exception 'INVALID_STATUS_TRANSITION'; end if;
 update public.orders set status=p_status,updated_at=now() where id=p_order_id;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description,metadata)
 values(v_order.company_id,p_order_id,v_user,'status_changed',coalesce(p_notes,'Estado actualizado'),jsonb_build_object('from',v_order.status,'to',p_status));
end;
$$;
revoke all on function public.transition_order(uuid,text,text) from public,anon;
grant execute on function public.transition_order(uuid,text,text) to authenticated;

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

create or replace function public.driver_update_delivery_status(p_order_id uuid,p_status text)
 returns void language plpgsql security definer set search_path='' as $$
declare v_assignment public.delivery_assignments%rowtype;v_driver public.drivers%rowtype;v_order public.orders%rowtype;v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 select a.* into v_assignment from public.delivery_assignments a join public.drivers d on d.id=a.driver_id
 where a.order_id=p_order_id and d.user_id=v_user and a.status in ('assigned','accepted','picked_up','on_the_way')
 order by a.assigned_at desc limit 1 for update of a;
 if not found then raise exception 'ACTIVE_ASSIGNMENT_NOT_FOUND'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 select * into v_driver from public.drivers where id=v_assignment.driver_id for update;
 if p_status='accepted' and v_assignment.status='assigned' then
  update public.delivery_assignments set status='accepted',accepted_at=now() where id=v_assignment.id;
 elsif p_status='picked_up' and v_assignment.status in ('assigned','accepted') then
  update public.delivery_assignments set status='picked_up',picked_up_at=now() where id=v_assignment.id;
  update public.orders set status='picked_up',updated_at=now() where id=p_order_id;
 elsif p_status='on_the_way' and v_assignment.status in ('picked_up','accepted') then
  update public.delivery_assignments set status='on_the_way' where id=v_assignment.id;
  update public.orders set status='on_the_way',updated_at=now() where id=p_order_id;
 elsif p_status in ('delivered','failed') and v_assignment.status in ('picked_up','on_the_way') then
  update public.delivery_assignments set status=p_status,completed_at=now() where id=v_assignment.id;
  update public.orders set status=p_status,delivered_at=case when p_status='delivered' then now() else null end,updated_at=now() where id=p_order_id;
  update public.drivers set status='available',updated_at=now() where id=v_driver.id
  and not exists(select 1 from public.delivery_assignments x where x.driver_id=v_driver.id and x.id<>v_assignment.id and x.status in ('assigned','accepted','picked_up','on_the_way'));
 else raise exception 'INVALID_DRIVER_STATUS_TRANSITION';
 end if;
 insert into public.delivery_events(company_id,order_id,actor_user_id,event_type,description,metadata)
 values(v_order.company_id,p_order_id,v_user,'driver_status','El repartidor actualizó la entrega',jsonb_build_object('status',p_status));
end;
$$;
revoke all on function public.driver_update_delivery_status(uuid,text) from public,anon;
grant execute on function public.driver_update_delivery_status(uuid,text) to authenticated;

create or replace function public.update_driver_location(p_latitude double precision,p_longitude double precision,p_accuracy double precision default null,p_heading double precision default null,p_speed double precision default null,p_order_id uuid default null)
 returns void language plpgsql security definer set search_path='' as $$
declare v_driver public.drivers%rowtype;v_order uuid:=p_order_id;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 if p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'INVALID_COORDINATES'; end if;
 select * into v_driver from public.drivers where user_id=auth.uid() for update;
 if not found then raise exception 'DRIVER_PROFILE_NOT_LINKED'; end if;
 if v_order is not null and not exists(select 1 from public.delivery_assignments a where a.order_id=v_order and a.driver_id=v_driver.id and a.status in ('assigned','accepted','picked_up','on_the_way')) then raise exception 'ORDER_NOT_ASSIGNED'; end if;
 if v_order is null then select a.order_id into v_order from public.delivery_assignments a where a.driver_id=v_driver.id and a.status in ('assigned','accepted','picked_up','on_the_way') order by a.assigned_at desc limit 1; end if;
 insert into public.driver_locations(company_id,driver_id,order_id,latitude,longitude,accuracy,heading,speed)
 values(v_driver.company_id,v_driver.id,v_order,p_latitude,p_longitude,p_accuracy,p_heading,p_speed);
end;
$$;
revoke all on function public.update_driver_location(double precision,double precision,double precision,double precision,double precision,uuid) from public,anon;
grant execute on function public.update_driver_location(double precision,double precision,double precision,double precision,double precision,uuid) to authenticated;

create or replace function public.create_driver_invite(p_driver_id uuid) returns text
 language plpgsql security definer set search_path='' as $$
declare v_driver public.drivers%rowtype;v_token text:=encode(gen_random_bytes(24),'hex');
begin
 select * into v_driver from public.drivers where id=p_driver_id;
 if not found then raise exception 'DRIVER_NOT_FOUND'; end if;
 if not private.has_company_role(v_driver.company_id,array['owner','admin','manager']) then raise exception 'NOT_ALLOWED'; end if;
 insert into public.driver_invites(company_id,driver_id,token_hash,expires_at,created_by)
 values(v_driver.company_id,v_driver.id,encode(digest(v_token,'sha256'),'hex'),now()+interval '72 hours',auth.uid());
 return v_token;
end;
$$;
revoke all on function public.create_driver_invite(uuid) from public,anon;
grant execute on function public.create_driver_invite(uuid) to authenticated;

create or replace function public.accept_driver_invite(p_token text) returns uuid
 language plpgsql security definer set search_path='' as $$
declare v_invite public.driver_invites%rowtype;v_uid uuid:=auth.uid();
begin
 if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
 if char_length(coalesce(p_token,''))<32 then raise exception 'INVALID_INVITE'; end if;
 select * into v_invite from public.driver_invites where token_hash=encode(digest(p_token,'sha256'),'hex') and used_at is null and expires_at>now() for update;
 if not found then raise exception 'INVITE_EXPIRED_OR_USED'; end if;
 if exists(select 1 from public.company_memberships where company_id=v_invite.company_id and user_id=v_uid and role<>'driver' and status='active') then raise exception 'USER_ALREADY_HAS_COMPANY_ROLE'; end if;
 update public.drivers set user_id=v_uid,updated_at=now() where id=v_invite.driver_id and (user_id is null or user_id=v_uid);
 if not found then raise exception 'DRIVER_ALREADY_LINKED'; end if;
 insert into public.company_memberships(company_id,user_id,role,status) values(v_invite.company_id,v_uid,'driver','active')
 on conflict(company_id,user_id) do update set role='driver',status='active';
 update public.driver_invites set used_at=now() where id=v_invite.id;
 return v_invite.company_id;
end;
$$;
revoke all on function public.accept_driver_invite(text) from public,anon;
grant execute on function public.accept_driver_invite(text) to authenticated;

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.branches enable row level security;
alter table public.company_memberships enable row level security;
alter table public.customers enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.products enable row level security;
alter table public.drivers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.driver_locations enable row level security;
alter table public.delivery_events enable row level security;
alter table public.cash_movements enable row level security;

create policy companies_read_member on public.companies for select to authenticated using((select private.is_company_member(id)));
create policy companies_update_admin on public.companies for update to authenticated using((select private.has_company_role(id,array['owner','admin']))) with check((select private.has_company_role(id,array['owner','admin'])));
create policy profiles_read_self_or_colleague on public.profiles for select to authenticated using(id=(select auth.uid()) or exists(select 1 from public.company_memberships a join public.company_memberships b on b.company_id=a.company_id where a.user_id=(select auth.uid()) and a.status='active' and b.user_id=profiles.id and b.status='active'));
create policy profiles_update_self on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy branches_read_member on public.branches for select to authenticated using((select private.is_company_member(company_id)));
create policy branches_manage_admin on public.branches for all to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager']))) with check((select private.has_company_role(company_id,array['owner','admin','manager'])));
create policy memberships_read_related on public.company_memberships for select to authenticated using(user_id=(select auth.uid()) or (select private.is_company_member(company_id)));
create policy customers_read_member on public.customers for select to authenticated using((select private.is_company_member(company_id)));
create policy customers_write_staff on public.customers for all to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher'])));
create policy customer_addresses_read_member on public.customer_addresses for select to authenticated using((select private.is_company_member(company_id)));
create policy customer_addresses_write_staff on public.customer_addresses for all to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher'])));
create policy products_read_member on public.products for select to authenticated using((select private.is_company_member(company_id)));
create policy products_manage_staff on public.products for all to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','operator'])));
create policy drivers_read_member on public.drivers for select to authenticated using((select private.is_company_member(company_id)) or user_id=(select auth.uid()));
create policy drivers_manage_admin_dispatch on public.drivers for all to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher'])));
create policy orders_read_staff_or_assigned_driver on public.orders for select to authenticated using((select private.is_company_member(company_id)) and ((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])) or (select private.is_assigned_driver(id))));
create policy orders_staff_update on public.orders for update to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher']))) with check((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher'])));
create policy order_items_read_staff_or_driver on public.order_items for select to authenticated using((select private.is_company_member(company_id)) and exists(select 1 from public.orders o where o.id=order_items.order_id and ((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])) or (select private.is_assigned_driver(o.id)))));
create policy assignments_read_staff_or_driver on public.delivery_assignments for select to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','operator','dispatcher','cashier'])) or exists(select 1 from public.drivers d where d.id=delivery_assignments.driver_id and d.user_id=(select auth.uid())));
create policy locations_read_staff on public.driver_locations for select to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','dispatcher'])));
create policy locations_read_driver_own on public.driver_locations for select to authenticated using(exists(select 1 from public.drivers d where d.id=driver_locations.driver_id and d.user_id=(select auth.uid())));
create policy events_read_member on public.delivery_events for select to authenticated using((select private.is_company_member(company_id)) or (select private.is_assigned_driver(order_id)));
create policy cash_read_finance on public.cash_movements for select to authenticated using((select private.has_company_role(company_id,array['owner','admin','manager','cashier'])));
create policy cash_insert_finance on public.cash_movements for insert to authenticated with check((select private.has_company_role(company_id,array['owner','admin','manager','cashier'])) and created_by=(select auth.uid()));

revoke all on all tables in schema public from anon;
grant select,update on public.companies to authenticated;
grant select,update on public.profiles to authenticated;
grant select,insert,update,delete on public.branches to authenticated;
grant select on public.company_memberships to authenticated;
grant select,insert,update,delete on public.customers to authenticated;
grant select,insert,update,delete on public.customer_addresses to authenticated;
grant select,insert,update,delete on public.products to authenticated;
grant select,insert,update,delete on public.drivers to authenticated;
grant select,update on public.orders to authenticated;
grant select on public.order_items,public.delivery_assignments,public.driver_locations,public.delivery_events to authenticated;
grant select,insert on public.cash_movements to authenticated;
grant usage,select on all sequences in schema public to authenticated;

do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.delivery_assignments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.driver_locations; exception when duplicate_object then null; end;
 end if;
end $$;
