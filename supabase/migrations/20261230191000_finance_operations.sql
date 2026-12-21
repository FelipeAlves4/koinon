-- FIN-B: all financial mutations are validated, scoped and audited in one DB transaction.
create function public.finance_save_category(p_organization_id uuid,p_id uuid,p_kind text,p_name text,p_active boolean default true)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); result_id uuid; current_kind text;
begin
  if actor is null or coalesce(koinon_private.finance_role(p_organization_id),'') not in ('administrador_financeiro','tesoureiro')
    or p_kind is null or p_kind not in ('receita','despesa')
    or char_length(trim(coalesce(p_name,''))) not between 2 and 80 or p_active is null
  then raise exception 'finance category denied'; end if;
  if p_id is null then
    insert into public.finance_categories(organization_id,kind,name,active,created_by)
      values(p_organization_id,p_kind,trim(p_name),p_active,actor) returning id into result_id;
  else
    select kind into current_kind from public.finance_categories
      where organization_id=p_organization_id and id=p_id for update;
    if current_kind is null or current_kind<>p_kind then raise exception 'finance category denied'; end if;
    update public.finance_categories set name=trim(p_name),active=p_active
      where organization_id=p_organization_id and id=p_id returning id into result_id;
  end if;
  return result_id;
end $$;
revoke all on function public.finance_save_category(uuid,uuid,text,text,boolean) from public,anon;
grant execute on function public.finance_save_category(uuid,uuid,text,text,boolean) to authenticated;

create function koinon_private.finance_validate_entry(p_organization_id uuid,p_kind text,p_category_id uuid,
 p_amount_cents bigint,p_occurred_on date,p_description text,p_contributor_person_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('receita','despesa') or p_category_id is null
    or p_amount_cents is null or p_amount_cents not between 1 and 999999999999
    or p_occurred_on is null or p_occurred_on>current_date+interval '1 day'
    or char_length(coalesce(p_description,''))>500
    or (p_kind='despesa' and p_contributor_person_id is not null)
    or not exists(select 1 from public.finance_categories c where c.organization_id=p_organization_id
      and c.id=p_category_id and c.kind=p_kind and c.active)
    or (p_contributor_person_id is not null and not exists(select 1 from public.people p
      where p.organization_id=p_organization_id and p.id=p_contributor_person_id))
  then raise exception 'invalid finance entry'; end if;
end $$;
revoke all on function koinon_private.finance_validate_entry(uuid,text,uuid,bigint,date,text,uuid) from public,anon,authenticated;

create function public.finance_create_entry(p_organization_id uuid,p_kind text,p_category_id uuid,
 p_amount_cents bigint,p_occurred_on date,p_description text default '',p_contributor_person_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); entry_id uuid;
begin
  if actor is null or coalesce(koinon_private.finance_role(p_organization_id),'') not in ('administrador_financeiro','tesoureiro')
  then raise exception 'finance entry denied'; end if;
  perform koinon_private.finance_validate_entry(p_organization_id,p_kind,p_category_id,p_amount_cents,
    p_occurred_on,p_description,p_contributor_person_id);
  insert into public.finance_entries(organization_id,kind,category_id,amount_cents,occurred_on,
    description,contributor_person_id,created_by)
    values(p_organization_id,p_kind,p_category_id,p_amount_cents,p_occurred_on,
      coalesce(trim(p_description),''),p_contributor_person_id,actor) returning id into entry_id;
  insert into public.finance_entry_events(organization_id,entry_id,actor_id,action,amount_cents,category_id)
    values(p_organization_id,entry_id,actor,'created',p_amount_cents,p_category_id);
  return entry_id;
end $$;
revoke all on function public.finance_create_entry(uuid,text,uuid,bigint,date,text,uuid) from public,anon;
grant execute on function public.finance_create_entry(uuid,text,uuid,bigint,date,text,uuid) to authenticated;

create function public.finance_void_entry(p_organization_id uuid,p_entry_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); old_entry public.finance_entries%rowtype;
begin
  if actor is null or coalesce(koinon_private.finance_role(p_organization_id),'') not in ('administrador_financeiro','tesoureiro')
    or char_length(trim(coalesce(p_reason,''))) not between 5 and 500
  then raise exception 'finance correction denied'; end if;
  select * into old_entry from public.finance_entries
    where organization_id=p_organization_id and id=p_entry_id for update;
  if not found or old_entry.status<>'lancado' then raise exception 'finance correction unavailable'; end if;
  update public.finance_entries set status='anulado',voided_by=actor,voided_at=now()
    where id=p_entry_id and organization_id=p_organization_id;
  insert into public.finance_entry_events(organization_id,entry_id,actor_id,action,reason,amount_cents,category_id)
    values(p_organization_id,p_entry_id,actor,'voided',trim(p_reason),old_entry.amount_cents,old_entry.category_id);
end $$;
revoke all on function public.finance_void_entry(uuid,uuid,text) from public,anon;
grant execute on function public.finance_void_entry(uuid,uuid,text) to authenticated;

create function public.finance_correct_entry(p_organization_id uuid,p_entry_id uuid,p_kind text,p_category_id uuid,
 p_amount_cents bigint,p_occurred_on date,p_description text,p_contributor_person_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); old_entry public.finance_entries%rowtype; replacement_id uuid;
 effective_contributor_id uuid;
begin
  if actor is null or coalesce(koinon_private.finance_role(p_organization_id),'') not in ('administrador_financeiro','tesoureiro')
    or char_length(trim(coalesce(p_reason,''))) not between 5 and 500
  then raise exception 'finance correction denied'; end if;
  select * into old_entry from public.finance_entries
    where organization_id=p_organization_id and id=p_entry_id for update;
  if not found or old_entry.status<>'lancado' then raise exception 'finance correction unavailable'; end if;
  effective_contributor_id:=case when p_kind='receita' then coalesce(p_contributor_person_id,old_entry.contributor_person_id) else null end;
  perform koinon_private.finance_validate_entry(p_organization_id,p_kind,p_category_id,p_amount_cents,
    p_occurred_on,p_description,effective_contributor_id);
  update public.finance_entries set status='anulado',voided_by=actor,voided_at=now()
    where id=p_entry_id and organization_id=p_organization_id;
  insert into public.finance_entry_events(organization_id,entry_id,actor_id,action,reason,amount_cents,category_id)
    values(p_organization_id,p_entry_id,actor,'voided',trim(p_reason),old_entry.amount_cents,old_entry.category_id);
  insert into public.finance_entries(organization_id,kind,category_id,amount_cents,occurred_on,
    description,contributor_person_id,created_by,correction_of_id)
    values(p_organization_id,p_kind,p_category_id,p_amount_cents,p_occurred_on,
      coalesce(trim(p_description),''),effective_contributor_id,actor,p_entry_id) returning id into replacement_id;
  insert into public.finance_entry_events(organization_id,entry_id,actor_id,action,reason,amount_cents,category_id)
    values(p_organization_id,replacement_id,actor,'corrected',trim(p_reason),p_amount_cents,p_category_id);
  return replacement_id;
end $$;
revoke all on function public.finance_correct_entry(uuid,uuid,text,uuid,bigint,date,text,uuid,text) from public,anon;
grant execute on function public.finance_correct_entry(uuid,uuid,text,uuid,bigint,date,text,uuid,text) to authenticated;

create function public.finance_save_settings(p_organization_id uuid,p_pix_key text,p_pix_type text,
 p_instructions text,p_published boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); old_settings public.finance_settings%rowtype;
 key_text text:=nullif(trim(p_pix_key),''); instructions_text text:=coalesce(trim(p_instructions),'');
begin
  if actor is null or koinon_private.finance_role(p_organization_id) is distinct from 'administrador_financeiro'
    or p_published is null or char_length(instructions_text)>1500
    or (key_text is null and (p_pix_type is not null or p_published))
    or (key_text is not null and (p_pix_type is null or p_pix_type not in ('cpf','cnpj','email','telefone','aleatoria')))
    or (p_pix_type='cpf' and key_text !~ '^[0-9]{11}$')
    or (p_pix_type='cnpj' and key_text !~ '^[0-9]{14}$')
    or (p_pix_type='email' and key_text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
    or (p_pix_type='telefone' and key_text !~ '^\+55[1-9][0-9]{10}$')
    or (p_pix_type='aleatoria' and key_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  then raise exception 'finance settings denied'; end if;
  select * into old_settings from public.finance_settings where organization_id=p_organization_id for update;
  if not found then raise exception 'finance settings unavailable'; end if;
  update public.finance_settings set pix_key=key_text,pix_type=p_pix_type,
    instructions=instructions_text,published=p_published,updated_by=actor,updated_at=now()
    where organization_id=p_organization_id;
  insert into public.finance_settings_events(organization_id,actor_id,action,key_changed,old_published,new_published)
    values(p_organization_id,actor,case when not old_settings.published and p_published then 'published'
      when old_settings.published and not p_published then 'unpublished' else 'saved' end,
      old_settings.pix_key is distinct from key_text,old_settings.published,p_published);
end $$;
revoke all on function public.finance_save_settings(uuid,text,text,text,boolean) from public,anon;
grant execute on function public.finance_save_settings(uuid,text,text,text,boolean) to authenticated;

create function public.finance_record_export(p_organization_id uuid,p_nominal boolean,p_purpose text,
 p_period_start date,p_period_end date)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); actor_role text:=koinon_private.finance_role(p_organization_id);
begin
  if actor is null or coalesce(actor_role,'') not in ('administrador_financeiro','tesoureiro')
    or p_nominal is null or (p_nominal and actor_role<>'administrador_financeiro')
    or char_length(trim(coalesce(p_purpose,''))) not between 5 and 300
    or p_period_start is null or p_period_end is null or p_period_start>=p_period_end
    or p_period_end>p_period_start+interval '366 days'
  then raise exception 'finance export denied'; end if;
  insert into public.finance_export_audit(organization_id,actor_id,nominal,purpose,period_start,period_end)
    values(p_organization_id,actor,p_nominal,trim(p_purpose),p_period_start,p_period_end);
end $$;
revoke all on function public.finance_record_export(uuid,boolean,text,date,date) from public,anon;
grant execute on function public.finance_record_export(uuid,boolean,text,date,date) to authenticated;

create function public.finance_period_summary(p_organization_id uuid,p_period_start date,p_period_end date)
returns table(month_start date,kind text,total_cents text,entry_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if koinon_private.finance_role(p_organization_id) is null
    or p_period_start is null or p_period_end is null or p_period_start>=p_period_end
    or p_period_end>p_period_start+interval '366 days'
  then raise exception 'finance report denied'; end if;
  return query select date_trunc('month',e.occurred_on)::date,e.kind,sum(e.amount_cents)::text,count(*)
    from public.finance_entries e where e.organization_id=p_organization_id and e.status='lancado'
      and e.occurred_on>=p_period_start and e.occurred_on<p_period_end
    group by 1,2 order by 1,2;
end $$;
revoke all on function public.finance_period_summary(uuid,date,date) from public,anon;
grant execute on function public.finance_period_summary(uuid,date,date) to authenticated;

create function public.finance_list_entries(p_organization_id uuid,p_period_start date,p_period_end date,
 p_kind text default null,p_category_id uuid default null,p_limit integer default 25,p_offset integer default 0)
returns table(id uuid,occurred_on date,kind text,category_id uuid,category_name text,
 amount_cents text,description text,contributor_name text,status text,correction_of_id uuid)
language plpgsql stable security definer set search_path='' as $$
declare actor_role text:=koinon_private.finance_role(p_organization_id);
begin
  if actor_role is null or p_period_start is null or p_period_end is null
    or p_period_start>=p_period_end or p_period_end>p_period_start+interval '366 days'
    or (p_kind is not null and p_kind not in ('receita','despesa'))
    or p_limit is null or p_offset is null or p_limit not between 1 and 100 or p_offset not between 0 and 100000
  then raise exception 'finance history denied'; end if;
  return query select e.id,e.occurred_on,e.kind,e.category_id,c.name,e.amount_cents::text,
    e.description,case when actor_role='administrador_financeiro' then p.name else null::text end,
    e.status,e.correction_of_id
    from public.finance_entries e
    join public.finance_categories c on (c.organization_id,c.id)=(e.organization_id,e.category_id)
    left join public.people p on (p.organization_id,p.id)=(e.organization_id,e.contributor_person_id)
    where e.organization_id=p_organization_id and e.occurred_on>=p_period_start and e.occurred_on<p_period_end
      and (p_kind is null or e.kind=p_kind) and (p_category_id is null or e.category_id=p_category_id)
    order by e.occurred_on desc,e.id desc limit p_limit offset p_offset;
end $$;
revoke all on function public.finance_list_entries(uuid,date,date,text,uuid,integer,integer) from public,anon;
grant execute on function public.finance_list_entries(uuid,date,date,text,uuid,integer,integer) to authenticated;

create function public.finance_export_rows(p_organization_id uuid,p_nominal boolean,p_purpose text,
 p_period_start date,p_period_end date,p_kind text default null,p_category_id uuid default null)
returns table(occurred_on date,kind text,category_name text,amount_cents text,description text,contributor_name text)
language plpgsql security definer set search_path='' as $$
declare actor uuid:=koinon_private.current_identity_id(); actor_role text:=koinon_private.finance_role(p_organization_id);
 row_count bigint;
begin
  if actor is null or coalesce(actor_role,'') not in ('administrador_financeiro','tesoureiro')
    or p_nominal is null or (p_nominal and actor_role<>'administrador_financeiro')
    or char_length(trim(coalesce(p_purpose,''))) not between 5 and 300
    or p_period_start is null or p_period_end is null or p_period_start>=p_period_end
    or p_period_end>p_period_start+interval '366 days'
    or (p_kind is not null and p_kind not in ('receita','despesa'))
  then raise exception 'finance export denied'; end if;
  select count(*) into row_count from public.finance_entries e
    where e.organization_id=p_organization_id and e.status='lancado'
      and e.occurred_on>=p_period_start and e.occurred_on<p_period_end
      and (p_kind is null or e.kind=p_kind) and (p_category_id is null or e.category_id=p_category_id);
  if row_count>5000 then raise exception 'finance export exceeds 5000 rows'; end if;
  insert into public.finance_export_audit(organization_id,actor_id,nominal,purpose,period_start,period_end)
    values(p_organization_id,actor,p_nominal,trim(p_purpose),p_period_start,p_period_end);
  return query select e.occurred_on,e.kind,c.name,e.amount_cents::text,e.description,
    case when p_nominal then p.name else null::text end
    from public.finance_entries e
    join public.finance_categories c on (c.organization_id,c.id)=(e.organization_id,e.category_id)
    left join public.people p on (p.organization_id,p.id)=(e.organization_id,e.contributor_person_id)
    where e.organization_id=p_organization_id and e.status='lancado'
      and e.occurred_on>=p_period_start and e.occurred_on<p_period_end
      and (p_kind is null or e.kind=p_kind) and (p_category_id is null or e.category_id=p_category_id)
    order by e.occurred_on,e.id;
end $$;
revoke all on function public.finance_export_rows(uuid,boolean,text,date,date,text,uuid) from public,anon;
grant execute on function public.finance_export_rows(uuid,boolean,text,date,date,text,uuid) to authenticated;
