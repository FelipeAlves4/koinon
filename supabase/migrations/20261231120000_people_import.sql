-- Spreadsheet import of people. Additive. Imported people never enter the "new member" / "new visitor" automations.
alter table public.people add column imported_at timestamptz;
alter table public.people add column birth_date date check (birth_date >= date '1900-01-01');

create table public.people_imports (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id),
  actor_user_id uuid not null,
  file_name text not null check (char_length(file_name) <= 200),
  total integer not null,
  imported integer not null,
  consent_declared boolean not null,
  skipped jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.people_imports enable row level security;
revoke all on public.people_imports from public, anon, authenticated;
grant select on public.people_imports to authenticated;
create policy people_imports_manager_read on public.people_imports for select to authenticated
  using (koinon_private.has_active_membership(organization_id, 'gestor'));

alter table public.people_audit_log drop constraint people_audit_log_action_check;
alter table public.people_audit_log add constraint people_audit_log_action_check check (action in
  ('person_created','person_updated','person_archived','person_reactivated','communication_consent_updated','person_imported'));

create or replace function koinon_private.flow_people_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.imported_at is not null then return new; end if;
  if new.status = 'visitante' then
    perform koinon_private.flow_dispatch_person(new.organization_id, new.id, 'novo_visitante', 'person:' || new.id::text || ':created');
  elsif new.status = 'membro' then
    perform koinon_private.flow_dispatch_person(new.organization_id, new.id, 'novo_membro', 'person:' || new.id::text || ':created');
  end if;
  return new;
end$$;

create or replace function koinon_private.flow_consent_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select * into p from public.people where id = new.person_id and organization_id = new.organization_id;
  if not found then return new; end if;
  if new.allowed then
    if p.imported_at is not null then return new; end if;
    if p.status = 'visitante' then
      perform koinon_private.flow_dispatch_person(new.organization_id, new.person_id, 'novo_visitante', 'person:' || new.person_id::text || ':created');
    elsif p.status = 'membro' then
      perform koinon_private.flow_dispatch_person(new.organization_id, new.person_id, 'novo_membro', 'person:' || new.person_id::text || ':created');
    end if;
  else
    update public.communication_outbox set status = 'bloqueada_por_consentimento', last_error = 'consent_revoked', updated_at = now()
      where organization_id = new.organization_id and person_id = new.person_id and purpose = new.purpose
        and status in ('agendada', 'pendente');
  end if;
  return new;
end$$;

create function koinon_private.import_people(
  p_import_id uuid, p_organization_id uuid, p_file_name text, p_consent_declared boolean, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := koinon_private.current_identity_id();
  v_row jsonb;
  v_previous record;
  v_name text; v_status text; v_phone text; v_email text; v_birth date; v_congregation uuid;
  v_id uuid; v_purpose text;
  v_imported integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_import_id is null or p_consent_declared is null or p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception 'invalid import';
  end if;
  -- Same lock as manual and public-form sign-up, so the duplicate check cannot race them.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('signup:' || p_organization_id::text, 0));
  select organization_id, imported, skipped into v_previous from public.people_imports where id = p_import_id;
  if found then
    if v_previous.organization_id <> p_organization_id then raise exception 'invalid import'; end if;
    return jsonb_build_object('imported', v_previous.imported, 'skipped', v_previous.skipped);
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    begin
      v_name := trim(v_row->>'name');
      v_status := v_row->>'status';
      v_phone := nullif(trim(v_row->>'phone'), '');
      v_email := nullif(lower(trim(v_row->>'email')), '');
      v_birth := nullif(v_row->>'birth_date', '')::date;
      v_congregation := (v_row->>'congregation_id')::uuid;
      if v_status not in ('membro', 'visitante') or v_birth > current_date then raise exception 'invalid row'; end if;
      perform koinon_private.validate_person(v_name, v_status, v_phone, v_email, v_congregation, p_organization_id);

      if not coalesce((v_row->>'confirm_duplicate')::boolean, false) and exists (
        select 1 from public.people p where p.organization_id = p_organization_id
          and ((v_phone is not null and p.phone = v_phone) or (v_email is not null and lower(p.email) = v_email))) then
        v_skipped := v_skipped || jsonb_build_object('line', v_row->'line', 'reason', 'duplicate');
        continue;
      end if;

      insert into public.people (organization_id, congregation_id, name, status, phone, email, birth_date, imported_at)
        values (p_organization_id, v_congregation, v_name, v_status, v_phone, v_email, v_birth, now())
        returning id into v_id;
      insert into public.people_audit_log (organization_id, person_id, actor_user_id, action, details)
        values (p_organization_id, v_id, v_actor, 'person_imported', jsonb_build_object('status', v_status, 'import_id', p_import_id));

      if p_consent_declared and v_phone is not null and coalesce((v_row->>'allow_whatsapp')::boolean, false) then
        foreach v_purpose in array array['acolhimento', 'eventos', 'comunicados'] loop
          insert into public.communication_preferences (organization_id, person_id, channel, purpose, allowed, recorded_at)
            values (p_organization_id, v_id, 'whatsapp', v_purpose, true, now());
          insert into public.people_audit_log (organization_id, person_id, actor_user_id, action, details)
            values (p_organization_id, v_id, v_actor, 'communication_consent_updated',
              jsonb_build_object('purpose', v_purpose, 'allowed', true, 'source', 'import', 'import_id', p_import_id));
        end loop;
      end if;
      v_imported := v_imported + 1;
    exception when others then
      -- One bad line never drops the batch. The database message stays on the server.
      v_skipped := v_skipped || jsonb_build_object('line', v_row->'line', 'reason', 'invalid');
    end;
  end loop;

  insert into public.people_imports (id, organization_id, actor_user_id, file_name, total, imported, consent_declared, skipped)
    values (p_import_id, p_organization_id, v_actor, left(coalesce(p_file_name, ''), 200),
      jsonb_array_length(p_rows), v_imported, p_consent_declared, v_skipped);
  return jsonb_build_object('imported', v_imported, 'skipped', v_skipped);
end$$;

create function koinon_private.set_person_birth_date(p_person_id uuid, p_organization_id uuid, p_birth_date date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_birth_date > current_date then raise exception 'invalid birth date'; end if;
  update public.people set birth_date = p_birth_date, updated_at = now()
    where id = p_person_id and organization_id = p_organization_id and birth_date is distinct from p_birth_date;
end$$;

create function koinon_private.find_existing_contacts(p_organization_id uuid, p_phones text[], p_emails text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if coalesce(pg_catalog.cardinality(p_phones), 0) > 2000 or coalesce(pg_catalog.cardinality(p_emails), 0) > 2000 then
    raise exception 'invalid import';
  end if;
  return jsonb_build_object(
    'phones', coalesce((select jsonb_agg(distinct p.phone) from public.people p
      where p.organization_id = p_organization_id and p.phone = any (p_phones)), '[]'::jsonb),
    'emails', coalesce((select jsonb_agg(distinct lower(p.email)) from public.people p
      where p.organization_id = p_organization_id and lower(p.email) = any (p_emails)), '[]'::jsonb));
end$$;

create function public.find_existing_contacts(p_organization_id uuid, p_phones text[], p_emails text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select koinon_private.find_existing_contacts(p_organization_id, p_phones, p_emails)$$;

create function public.import_people(
  p_import_id uuid, p_organization_id uuid, p_file_name text, p_consent_declared boolean, p_rows jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select koinon_private.import_people(p_import_id, p_organization_id, p_file_name, p_consent_declared, p_rows)$$;
create function public.set_person_birth_date(p_person_id uuid, p_organization_id uuid, p_birth_date date)
returns void language sql security invoker set search_path = '' as $$
  select koinon_private.set_person_birth_date(p_person_id, p_organization_id, p_birth_date)$$;

revoke all on function koinon_private.find_existing_contacts(uuid,text[],text[]), public.find_existing_contacts(uuid,text[],text[]),
  koinon_private.import_people(uuid,uuid,text,boolean,jsonb), public.import_people(uuid,uuid,text,boolean,jsonb),
  koinon_private.set_person_birth_date(uuid,uuid,date), public.set_person_birth_date(uuid,uuid,date)
  from public, anon, authenticated;
grant execute on function koinon_private.find_existing_contacts(uuid,text[],text[]), public.find_existing_contacts(uuid,text[],text[]),
  koinon_private.import_people(uuid,uuid,text,boolean,jsonb), public.import_people(uuid,uuid,text,boolean,jsonb),
  koinon_private.set_person_birth_date(uuid,uuid,date), public.set_person_birth_date(uuid,uuid,date)
  to authenticated;
