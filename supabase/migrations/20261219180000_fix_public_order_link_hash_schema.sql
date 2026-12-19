create or replace function public.get_public_order_menu(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
begin
  if char_length(coalesce(p_token,'')) <> 64 then raise exception 'INVALID_ORDER_LINK'; end if;
  select jsonb_build_object(
    'company_name', c.name,
    'branch_name', b.name,
    'locality', b.locality,
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'description', p.description,
        'category', p.category, 'price', p.price, 'image_url', p.image_url
      ) order by p.category nulls last, p.name)
      from public.products p where p.company_id = c.id and p.is_available
    ), '[]'::jsonb)
  ) into v_result
  from public.public_order_links l
  join public.companies c on c.id = l.company_id
  join public.branches b on b.id = l.branch_id and b.is_active
  where l.token_hash = encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex')
    and l.is_active;
  if v_result is null then raise exception 'ORDER_LINK_UNAVAILABLE'; end if;
  return v_result;
end;
$function$;

create or replace function public.create_public_order(
  p_token text, p_customer_name text, p_customer_phone text, p_address text,
  p_neighborhood text, p_locality text, p_references text,
  p_latitude double precision, p_longitude double precision,
  p_payment_method text, p_notes text, p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_link public.public_order_links%rowtype;
  v_company public.companies%rowtype;
  v_customer uuid;
  v_order uuid;
  v_order_number bigint;
  v_phone text := regexp_replace(coalesce(p_customer_phone,''), '[^0-9]', '', 'g');
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_line numeric(12,2);
  v_subtotal numeric(12,2) := 0;
begin
  if char_length(coalesce(p_token,'')) <> 64 then raise exception 'INVALID_ORDER_LINK'; end if;
  select * into v_link from public.public_order_links l
  where l.token_hash = encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex')
    and l.is_active for share;
  if not found then raise exception 'ORDER_LINK_UNAVAILABLE'; end if;
  select * into v_company from public.companies c where c.id = v_link.company_id;
  if char_length(trim(coalesce(p_customer_name,''))) not between 2 and 120 then raise exception 'INVALID_CUSTOMER_NAME'; end if;
  if char_length(v_phone) not between 8 and 15 then raise exception 'INVALID_CUSTOMER_PHONE'; end if;
  if char_length(trim(coalesce(p_address,''))) < 4 then raise exception 'INVALID_ADDRESS'; end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180) then raise exception 'INVALID_COORDINATES'; end if;
  if p_latitude is null and p_longitude is not null then raise exception 'INVALID_COORDINATES'; end if;
  if coalesce(p_payment_method,'') not in ('cash','transfer','card','other') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'INVALID_ITEMS'; end if;
  insert into public.customers(company_id, full_name, phone)
  values(v_link.company_id, trim(p_customer_name), v_phone)
  on conflict(company_id, phone) do update set full_name = excluded.full_name, updated_at = now()
  returning id into v_customer;
  insert into public.customer_addresses(company_id, customer_id, street, neighborhood, locality, references_text, latitude, longitude, is_default)
  values(v_link.company_id, v_customer, trim(p_address), nullif(trim(coalesce(p_neighborhood,'')), ''),
    coalesce(nullif(trim(coalesce(p_locality,'')), ''), 'San Miguel de Tucumán'),
    nullif(trim(coalesce(p_references,'')), ''), p_latitude, p_longitude, false);
  insert into public.orders(company_id, branch_id, customer_id, customer_name, customer_phone,
    delivery_address, neighborhood, locality, address_references, latitude, longitude,
    source, status, payment_method, payment_status, delivery_fee, discount, notes, created_by)
  values(v_link.company_id, v_link.branch_id, v_customer, trim(p_customer_name), v_phone,
    trim(p_address), nullif(trim(coalesce(p_neighborhood,'')), ''),
    coalesce(nullif(trim(coalesce(p_locality,'')), ''), 'San Miguel de Tucumán'),
    nullif(trim(coalesce(p_references,'')), ''), p_latitude, p_longitude,
    'web', 'received', p_payment_method, 'pending', 0, 0, nullif(trim(coalesce(p_notes,'')), ''), null)
  returning id, order_number into v_order, v_order_number;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'product_id','') = '' then raise exception 'INVALID_PRODUCT'; end if;
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    if v_qty not between 1 and 99 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_product from public.products p
    where p.id = (v_item->>'product_id')::uuid and p.company_id = v_link.company_id and p.is_available;
    if not found then raise exception 'PRODUCT_NOT_AVAILABLE'; end if;
    v_line := v_product.price * v_qty;
    v_subtotal := v_subtotal + v_line;
    insert into public.order_items(company_id, order_id, product_id, product_name, image_url, quantity, unit_price, line_total, notes)
    values(v_link.company_id, v_order, v_product.id, v_product.name, v_product.image_url, v_qty, v_product.price,
      v_line, nullif(trim(coalesce(v_item->>'notes','')), ''));
  end loop;
  update public.orders set subtotal = v_subtotal, total = v_subtotal where id = v_order;
  insert into public.delivery_events(company_id, order_id, actor_user_id, event_type, description, metadata)
  values(v_link.company_id, v_order, null, 'created', 'Pedido solicitado desde el enlace público',
    jsonb_build_object('source','public_link'));
  return jsonb_build_object('order_id', v_order, 'order_number', v_order_number);
end;
$function$;
