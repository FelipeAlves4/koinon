-- Sprint 1: local-only until reviewed and applied through the established release flow.
-- Templates contain operational copy only. Recipient resolution and provider delivery remain outside this migration.
create table public.communication_templates (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 name text not null check(char_length(trim(name)) between 3 and 100),
 purpose text not null check(purpose in ('boas-vindas','lembrete-de-culto','acompanhamento-de-visitante','convite-para-evento','aniversario')),
 body text not null check(char_length(trim(body)) between 1 and 1200),
 active boolean not null default true,
 created_by uuid not null references auth.users(id),
 updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,id)
);
create table public.communication_template_audit_log (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 template_id uuid not null,
 actor_user_id uuid not null references auth.users(id),
 action text not null check(action in ('template_created','template_updated','template_duplicated','template_activated','template_deactivated')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 foreign key(organization_id,template_id) references public.communication_templates(organization_id,id)
);
alter table public.communication_templates enable row level security;
alter table public.communication_template_audit_log enable row level security;
revoke all on public.communication_templates,public.communication_template_audit_log from public,anon,authenticated;
grant select on public.communication_templates,public.communication_template_audit_log to authenticated;
create policy communication_templates_manager_read on public.communication_templates for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy communication_template_audit_manager_read on public.communication_template_audit_log for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create index communication_templates_org_updated_idx on public.communication_templates(organization_id,updated_at desc);
create index communication_template_audit_org_template_idx on public.communication_template_audit_log(organization_id,template_id,created_at desc);

create or replace function koinon_private.validate_communication_template(p_name text,p_purpose text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v_variable text[];
begin
 if char_length(trim(coalesce(p_name,''))) not between 3 and 100 then raise exception 'invalid template name'; end if;
 if p_purpose not in ('boas-vindas','lembrete-de-culto','acompanhamento-de-visitante','convite-para-evento','aniversario') then raise exception 'invalid template purpose'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 1200 then raise exception 'invalid template body'; end if;
 for v_variable in select regexp_matches(p_body, $re$\{([^{}]+)\}$re$, 'g') loop
  if v_variable[1] not in ('nome','igreja','data','evento') then raise exception 'unsupported template variable'; end if;
 end loop;
end$$;

create or replace function koinon_private.save_communication_template(p_template_id uuid,p_organization_id uuid,p_name text,p_purpose text,p_body text,p_active boolean default true) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_action text;
begin
 perform koinon_private.assert_people_manager(p_organization_id); perform koinon_private.validate_communication_template(p_name,p_purpose,p_body);
 if p_template_id is null then
  insert into public.communication_templates(organization_id,name,purpose,body,active,created_by,updated_by) values(p_organization_id,trim(p_name),p_purpose,trim(p_body),coalesce(p_active,true),auth.uid(),auth.uid()) returning id into v_id;
  v_action='template_created';
 else
  update public.communication_templates set name=trim(p_name),purpose=p_purpose,body=trim(p_body),active=coalesce(p_active,true),updated_by=auth.uid(),updated_at=now() where id=p_template_id and organization_id=p_organization_id returning id into v_id;
  if v_id is null then raise exception 'template not found'; end if; v_action='template_updated';
 end if;
 insert into public.communication_template_audit_log(organization_id,template_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),v_action,jsonb_build_object('purpose',p_purpose,'active',coalesce(p_active,true)));
 return v_id;
end$$;
create or replace function koinon_private.duplicate_communication_template(p_template_id uuid,p_organization_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare v_source public.communication_templates%rowtype; v_id uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 select * into v_source from public.communication_templates where id=p_template_id and organization_id=p_organization_id;
 if not found then raise exception 'template not found'; end if;
 insert into public.communication_templates(organization_id,name,purpose,body,active,created_by,updated_by) values(p_organization_id,left(v_source.name||' (cópia)',100),v_source.purpose,v_source.body,false,auth.uid(),auth.uid()) returning id into v_id;
 insert into public.communication_template_audit_log(organization_id,template_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),'template_duplicated',jsonb_build_object('source_template_id',p_template_id));
 return v_id;
end$$;
create or replace function koinon_private.set_communication_template_active(p_template_id uuid,p_organization_id uuid,p_active boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 update public.communication_templates set active=p_active,updated_by=auth.uid(),updated_at=now() where id=p_template_id and organization_id=p_organization_id returning id into v_id;
 if v_id is null then raise exception 'template not found'; end if;
 insert into public.communication_template_audit_log(organization_id,template_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),case when p_active then 'template_activated' else 'template_deactivated' end,jsonb_build_object('active',p_active));
end$$;
create or replace function public.save_communication_template(p_template_id uuid,p_organization_id uuid,p_name text,p_purpose text,p_body text,p_active boolean default true) returns uuid language sql security invoker set search_path='' as $$select koinon_private.save_communication_template(p_template_id,p_organization_id,p_name,p_purpose,p_body,p_active)$$;
create or replace function public.duplicate_communication_template(p_template_id uuid,p_organization_id uuid) returns uuid language sql security invoker set search_path='' as $$select koinon_private.duplicate_communication_template(p_template_id,p_organization_id)$$;
create or replace function public.set_communication_template_active(p_template_id uuid,p_organization_id uuid,p_active boolean) returns void language sql security invoker set search_path='' as $$select koinon_private.set_communication_template_active(p_template_id,p_organization_id,p_active)$$;
revoke all on function koinon_private.validate_communication_template(text,text,text),koinon_private.save_communication_template(uuid,uuid,text,text,text,boolean),koinon_private.duplicate_communication_template(uuid,uuid),koinon_private.set_communication_template_active(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function koinon_private.save_communication_template(uuid,uuid,text,text,text,boolean),koinon_private.duplicate_communication_template(uuid,uuid),koinon_private.set_communication_template_active(uuid,uuid,boolean) to authenticated;
revoke all on function public.save_communication_template(uuid,uuid,text,text,text,boolean),public.duplicate_communication_template(uuid,uuid),public.set_communication_template_active(uuid,uuid,boolean) from public,anon;
grant execute on function public.save_communication_template(uuid,uuid,text,text,text,boolean),public.duplicate_communication_template(uuid,uuid),public.set_communication_template_active(uuid,uuid,boolean) to authenticated;
