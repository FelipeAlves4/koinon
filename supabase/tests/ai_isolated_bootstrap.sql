-- Minimal predecessor schema for isolated PostgreSQL execution of the two new migrations.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema extensions;
create schema koinon_private;
create extension if not exists pgcrypto with schema extensions;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth,koinon_private to authenticated;
grant usage on schema extensions to authenticated;
grant usage on schema public to authenticated;
grant execute on function auth.uid() to authenticated;

create table public.organizations(id uuid primary key,name text not null,status text not null);
create table public.organization_memberships(organization_id uuid,user_id uuid,role text,active boolean,
 primary key(organization_id,user_id));
create table public.platform_administrators(user_id uuid primary key,active boolean not null);
create table public.platform_audit_log(id uuid primary key default gen_random_uuid(),
 actor_user_id uuid not null,action text not null,
 organization_id uuid references public.organizations(id),details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 constraint platform_audit_log_action_check check(action in
 ('membership_assigned','membership_revoked','organization_created','organization_updated',
 'organization_status_changed','congregation_created','congregation_updated')));
create function koinon_private.is_platform_administrator() returns boolean
 language sql security definer set search_path='' as $$
 select exists(select 1 from public.platform_administrators
  where user_id=auth.uid() and active=true)
$$;
create function koinon_private.assert_platform_administrator() returns void
 language plpgsql security definer set search_path='' as $$
begin
 if not koinon_private.is_platform_administrator() then raise exception 'platform admin required';end if;
end$$;
create function koinon_private.assert_people_manager(p_org uuid) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.organization_memberships m
  join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org and m.user_id=auth.uid()
   and m.role='gestor' and m.active and o.status='active')
  then raise exception 'manager required';end if;
end$$;
grant execute on function koinon_private.is_platform_administrator(),
 koinon_private.assert_platform_administrator(),koinon_private.assert_people_manager(uuid)
 to authenticated;

create table public.connect_conversations(id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),user_id uuid not null,
 provider text not null default 'simulator',status text not null default 'active',
 expires_at timestamptz not null default now()+interval '24 hours',
 created_at timestamptz not null default now(),last_message_at timestamptz not null default now(),
 unique(organization_id,id));
create table public.connect_messages(id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,conversation_id uuid not null,
 role text not null check(role in ('user','assistant','system')),
 content text not null,external_message_id text,metadata jsonb not null default '{}'::jsonb,
 turn_order bigint generated always as identity,created_at timestamptz not null default now(),
 unique(organization_id,external_message_id),
 foreign key(organization_id,conversation_id) references public.connect_conversations(organization_id,id));
create table public.connect_pending_actions(id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,conversation_id uuid not null,user_id uuid not null,
 status text not null,expires_at timestamptz not null,created_at timestamptz not null default now());
create function koinon_private.connect_open(p_org uuid) returns uuid
 language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 perform koinon_private.assert_people_manager(p_org);
 insert into public.connect_conversations(organization_id,user_id)
 values(p_org,auth.uid()) returning id into v_id;
 return v_id;
end$$;
create function koinon_private.connect_lock_conversation(p_org uuid,p_conversation uuid)
 returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_org);
 perform 1 from public.connect_conversations where organization_id=p_org
  and id=p_conversation and user_id=auth.uid() and status='active'
  and expires_at>now() for update;
 if not found then raise exception 'own conversation required';end if;
end$$;
create function koinon_private.connect_insert_message(p_org uuid,p_conversation uuid,
 p_role text,p_content text,p_external text,p_metadata jsonb) returns void
 language plpgsql security definer set search_path='' as $$
begin
 insert into public.connect_messages(organization_id,conversation_id,role,content,
  external_message_id,metadata)
 values(p_org,p_conversation,p_role,p_content,p_external,p_metadata);
end$$;
revoke all on public.connect_conversations,public.connect_messages,
 public.connect_pending_actions,public.organization_memberships,
 public.platform_administrators,public.platform_audit_log from public,anon,authenticated;
alter table public.connect_messages enable row level security;
grant select on public.connect_messages to authenticated;
create policy own_connect_messages on public.connect_messages for select to authenticated
 using(exists(select 1 from public.connect_conversations c
  where c.id=conversation_id and c.organization_id=connect_messages.organization_id
   and c.user_id=auth.uid()));
grant select on public.connect_conversations to authenticated;
alter table public.connect_conversations enable row level security;
create policy own_connect_conversations on public.connect_conversations for select to authenticated
 using(user_id=auth.uid());

insert into public.organizations(id,name,status) values
 ('11111111-1111-4111-8111-111111111111','Alpha','active'),
 ('22222222-2222-4222-8222-222222222222','Beta','active');
insert into public.organization_memberships(organization_id,user_id,role,active) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','gestor',true),
 ('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','gestor',true),
 ('11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc','colaborador',true);
insert into public.platform_administrators(user_id,active) values
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
