create or replace function public.create_public_order_link(p_branch_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_company uuid;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;

  select b.company_id into v_company
  from public.branches b
  where b.id = p_branch_id and b.is_active
    and private.has_company_role(b.company_id, array['owner','admin','manager','operator','dispatcher']);

  if v_company is null then raise exception 'NOT_ALLOWED'; end if;

  update public.public_order_links
  set is_active = false, updated_at = now()
  where company_id = v_company and branch_id = p_branch_id and is_active;

  insert into public.public_order_links(company_id, branch_id, token_hash, created_by)
  values(v_company, p_branch_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), auth.uid());

  return v_token;
end;
$function$;
