-- Operational People module. All writes are brokered by manager-only functions.
alter table public.people add column if not exists email text;
alter table public.people add column if not exists family_group_id uuid;
alter table public.people add column if not exists updated_at timestamptz not null default now();
alter table public.people add column if not exists archived_at timestamptz;
alter table public.people add column if not exists archived_by uuid references auth.users(id);
alter table public.people add column status_before_archive text check(status_before_archive in ('membro','visitante'));
create table if not exists public.family_groups (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),name text not null check(char_length(trim(name)) between 1 and 120),created_at timestamptz not null default now(),unique(organization_id,id));
alter table public.people add constraint people_family_group_tenant_fk foreign key (organization_id,family_group_id) references public.family_groups(organization_id,id);
create table if not exists public.people_audit_log (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),person_id uuid not null,actor_user_id uuid not null references auth.users(id),action text not null check(action in ('person_created','person_updated','person_archived','person_reactivated','communication_consent_updated')),details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),foreign key(organization_id,person_id) references public.people(organization_id,id));
alter table public.family_groups enable row level security; alter table public.people_audit_log enable row level security;
revoke all on public.family_groups,public.people_audit_log from public,anon,authenticated;
grant select on public.family_groups,public.people_audit_log to authenticated;
create policy family_group_manager_read on public.family_groups for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy people_audit_manager_read on public.people_audit_log for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create index if not exists people_operational_idx on public.people(organization_id,status,created_at desc);
create index if not exists people_name_idx on public.people(organization_id,name);
create index if not exists people_audit_idx on public.people_audit_log(organization_id,person_id,created_at desc);

create or replace function koinon_private.assert_people_manager(p_organization_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_organization_id is null or not koinon_private.has_active_membership(p_organization_id,'gestor') then raise exception 'active organization manager required'; end if;
end$$;
create or replace function koinon_private.validate_person(p_name text,p_status text,p_phone text,p_email text,p_congregation_id uuid,p_organization_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_name is null or char_length(trim(p_name)) not between 1 and 160 or p_status is null or p_status not in ('membro','visitante','arquivado') or p_congregation_id is null then raise exception 'invalid person data'; end if;
 if p_phone is not null and (p_phone !~ '^[+][1-9][0-9]{7,14}$') then raise exception 'invalid phone'; end if;
 if p_email is not null and (char_length(trim(p_email)) > 254 or trim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then raise exception 'invalid email'; end if;
 if not exists(select 1 from public.congregations c where c.id=p_congregation_id and c.organization_id=p_organization_id and c.active) then raise exception 'active congregation required'; end if;
end$$;
create or replace function koinon_private.save_person(p_person_id uuid,p_organization_id uuid,p_name text,p_status text,p_congregation_id uuid,p_phone text default null,p_email text default null,p_family_group_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_action text; v_previous_status text;
begin
 perform koinon_private.assert_people_manager(p_organization_id); perform koinon_private.validate_person(p_name,p_status,p_phone,p_email,p_congregation_id,p_organization_id);
 if p_family_group_id is not null and not exists(select 1 from public.family_groups f where f.id=p_family_group_id and f.organization_id=p_organization_id) then raise exception 'family group not found'; end if;
 if p_person_id is null then
   insert into public.people(organization_id,congregation_id,name,status,phone,email,family_group_id,archived_at,archived_by,status_before_archive) values(p_organization_id,p_congregation_id,trim(p_name),p_status,nullif(trim(p_phone),''),nullif(lower(trim(p_email)),''),p_family_group_id,case when p_status='arquivado' then now() end,case when p_status='arquivado' then auth.uid() end,case when p_status='arquivado' then 'visitante' end) returning id into v_id; v_action='person_created';
 else
   select status into v_previous_status from public.people where id=p_person_id and organization_id=p_organization_id for update;
   if not found then raise exception 'person not found'; end if;
   update public.people set name=trim(p_name),status=p_status,congregation_id=p_congregation_id,phone=nullif(trim(p_phone),''),email=nullif(lower(trim(p_email)),''),family_group_id=p_family_group_id,updated_at=now(),status_before_archive=case when p_status='arquivado' then case when status='arquivado' then coalesce(status_before_archive,'visitante') else status end else null end,archived_at=case when p_status='arquivado' then coalesce(archived_at,now()) else null end,archived_by=case when p_status='arquivado' then coalesce(archived_by,auth.uid()) else null end where id=p_person_id and organization_id=p_organization_id returning id into v_id;
   if v_id is null then raise exception 'person not found'; end if; v_action=case when p_status='arquivado' and v_previous_status<>'arquivado' then 'person_archived' when p_status<>'arquivado' and v_previous_status='arquivado' then 'person_reactivated' else 'person_updated' end;
 end if;
 insert into public.people_audit_log(organization_id,person_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),v_action,jsonb_build_object('status',p_status)); return v_id;
end$$;
create or replace function koinon_private.set_person_archived(p_person_id uuid,p_organization_id uuid,p_archived boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_status text; v_congregation uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id); if p_person_id is null or p_archived is null then raise exception 'invalid archive arguments'; end if;
 select status,congregation_id into v_status,v_congregation from public.people where id=p_person_id and organization_id=p_organization_id for update;
 if not found then raise exception 'person not found'; end if;
 if (p_archived and v_status='arquivado') or (not p_archived and v_status<>'arquivado') then return; end if;
 if not p_archived and not exists(select 1 from public.congregations c where c.id=v_congregation and c.organization_id=p_organization_id and c.active) then raise exception 'active congregation required'; end if;
 update public.people set status=case when p_archived then 'arquivado' else coalesce(status_before_archive,'visitante') end,status_before_archive=case when p_archived then status else null end,archived_at=case when p_archived then now() else null end,archived_by=case when p_archived then auth.uid() else null end,updated_at=now() where id=p_person_id and organization_id=p_organization_id;
 insert into public.people_audit_log(organization_id,person_id,actor_user_id,action) values(p_organization_id,p_person_id,auth.uid(),case when p_archived then 'person_archived' else 'person_reactivated' end);
end$$;
create or replace function koinon_private.set_communication_consent(p_person_id uuid,p_organization_id uuid,p_purpose text,p_allowed boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_organization_id); if p_person_id is null or p_allowed is null or p_purpose is null or p_purpose not in ('acolhimento','eventos','comunicados') then raise exception 'invalid consent arguments'; end if;
 if not exists(select 1 from public.people p join public.congregations c on c.id=p.congregation_id and c.organization_id=p.organization_id where p.id=p_person_id and p.organization_id=p_organization_id and (not p_allowed or (p.status <> 'arquivado' and c.active))) then raise exception 'active person not found'; end if;
 insert into public.communication_preferences(organization_id,person_id,channel,purpose,allowed,recorded_at) values(p_organization_id,p_person_id,'whatsapp',p_purpose,p_allowed,now()) on conflict(organization_id,person_id,channel,purpose) do update set allowed=excluded.allowed,recorded_at=excluded.recorded_at;
 insert into public.people_audit_log(organization_id,person_id,actor_user_id,action,details) values(p_organization_id,p_person_id,auth.uid(),'communication_consent_updated',jsonb_build_object('purpose',p_purpose,'allowed',p_allowed));
end$$;
revoke all on function koinon_private.assert_people_manager(uuid),koinon_private.validate_person(text,text,text,text,uuid,uuid),koinon_private.save_person(uuid,uuid,text,text,uuid,text,text,uuid),koinon_private.set_person_archived(uuid,uuid,boolean),koinon_private.set_communication_consent(uuid,uuid,text,boolean) from public,anon;
revoke execute on function koinon_private.assert_people_manager(uuid),koinon_private.validate_person(text,text,text,text,uuid,uuid) from authenticated;
grant execute on function koinon_private.save_person(uuid,uuid,text,text,uuid,text,text,uuid),koinon_private.set_person_archived(uuid,uuid,boolean),koinon_private.set_communication_consent(uuid,uuid,text,boolean) to authenticated;
create or replace function public.save_person(p_person_id uuid,p_organization_id uuid,p_name text,p_status text,p_congregation_id uuid,p_phone text default null,p_email text default null,p_family_group_id uuid default null) returns uuid language sql security invoker set search_path='' as $$select koinon_private.save_person(p_person_id,p_organization_id,p_name,p_status,p_congregation_id,p_phone,p_email,p_family_group_id)$$;
create or replace function public.set_person_archived(p_person_id uuid,p_organization_id uuid,p_archived boolean) returns void language sql security invoker set search_path='' as $$select koinon_private.set_person_archived(p_person_id,p_organization_id,p_archived)$$;
create or replace function public.set_communication_consent(p_person_id uuid,p_organization_id uuid,p_purpose text,p_allowed boolean) returns void language sql security invoker set search_path='' as $$select koinon_private.set_communication_consent(p_person_id,p_organization_id,p_purpose,p_allowed)$$;
revoke all on function public.save_person(uuid,uuid,text,text,uuid,text,text,uuid),public.set_person_archived(uuid,uuid,boolean),public.set_communication_consent(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.save_person(uuid,uuid,text,text,uuid,text,text,uuid),public.set_person_archived(uuid,uuid,boolean),public.set_communication_consent(uuid,uuid,text,boolean) to authenticated;
