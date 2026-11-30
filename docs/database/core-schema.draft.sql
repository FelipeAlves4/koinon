-- PROPOSTA NÃO VALIDADA. Executar somente em ambiente descartável dedicado ao Koinon.
begin;
create table public.organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(trim(name)) between 1 and 160),
 created_at timestamptz not null default now()
);
create table public.organization_memberships (
 organization_id uuid not null references public.organizations(id),
 user_id uuid not null references auth.users(id),
 role text not null check(role in ('gestor','lider','colaborador')),
 active boolean not null default true,
 primary key(organization_id,user_id)
);
create index on public.organization_memberships(user_id,active);
create table public.congregations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 name text not null,
 unique(organization_id,id)
);
create table public.people (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 congregation_id uuid not null,
 name text not null check(char_length(trim(name)) between 1 and 160),
 status text not null check(status in ('membro','visitante','arquivado')),
 phone text check(phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
 created_at timestamptz not null default now(),
 unique(organization_id,id),
 foreign key(organization_id,congregation_id) references public.congregations(organization_id,id)
);
create table public.communication_preferences (
 organization_id uuid not null,
 person_id uuid not null,
 channel text not null check(channel='whatsapp'),
 purpose text not null check(purpose in ('acolhimento','eventos','comunicados')),
 allowed boolean not null default false,
 recorded_at timestamptz not null default now(),
 primary key(organization_id,person_id,channel,purpose),
 foreign key(organization_id,person_id) references public.people(organization_id,id)
);
create table public.campaigns (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 title text not null check(char_length(trim(title)) between 1 and 100),
 body text not null check(char_length(trim(body)) between 1 and 2000),
 purpose text not null check(purpose in ('acolhimento','eventos','comunicados')),
 planned_date date not null,
 created_at timestamptz not null default now(),
 unique(organization_id,id)
);
create table public.campaign_recipients (
 organization_id uuid not null,
 campaign_id uuid not null,
 person_id uuid not null,
 status text not null default 'pending' check(status in ('pending','cancelled')),
 primary key(organization_id,campaign_id,person_id),
 foreign key(organization_id,campaign_id) references public.campaigns(organization_id,id),
 foreign key(organization_id,person_id) references public.people(organization_id,id)
);
create table public.visits (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 person_id uuid not null,
 visited_at date not null,
 foreign key(organization_id,person_id) references public.people(organization_id,id)
);
create table public.journeys (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 person_id uuid not null,
 assigned_user_id uuid,
 stage text not null check(stage in ('primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado')),
 due_date date,
 unique(organization_id,person_id),
 foreign key(organization_id,person_id) references public.people(organization_id,id),
 foreign key(organization_id,assigned_user_id) references public.organization_memberships(organization_id,user_id)
);
-- Fail closed: only own active membership; managers read their own organization.
-- Leader/colaborador access to personal data remains denied until separate policies are tested.
alter table public.organization_memberships enable row level security;
revoke all on public.organization_memberships from public, anon, authenticated;
grant select on public.organization_memberships to authenticated;
create policy own_membership on public.organization_memberships for select to authenticated
 using(user_id=(select auth.uid()) and active and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false');
alter table public.organizations enable row level security;
revoke all on public.organizations from public, anon, authenticated;
grant select on public.organizations to authenticated;
create policy own_organization on public.organizations for select to authenticated
 using(exists(select 1 from public.organization_memberships m where m.organization_id=organizations.id and m.user_id=(select auth.uid()) and m.active));
-- Read only for pilot foundation. No client write permissions, including membership changes.
do $$
declare t text;
begin
 foreach t in array array['congregations','people','communication_preferences','campaigns','campaign_recipients','visits','journeys'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy manager_read on public.%I for select to authenticated using (exists (select 1 from public.organization_memberships m where m.organization_id=%I.organization_id and m.user_id=(select auth.uid()) and m.active and m.role=''gestor''))',t,t);
 end loop;
end $$;
create index on public.visits(organization_id,person_id);
create index on public.campaign_recipients(organization_id,person_id);
commit;
