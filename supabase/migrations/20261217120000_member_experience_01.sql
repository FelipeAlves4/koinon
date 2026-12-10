-- ME 01: account invitation, human review, and member access. No operational
-- People grant is added. The public token discloses only the church name.
create table public.member_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{22}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references koinon_private.identities(id),
  created_at timestamptz not null default now(),
  unique (organization_id,id)
);
create index member_invites_org_idx on public.member_invites(organization_id,created_at desc);

create table public.member_access_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  identity_id uuid not null references koinon_private.identities(id),
  invite_id uuid not null,
  requested_name text not null check (char_length(trim(requested_name)) between 2 and 160),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  person_id uuid,
  reviewed_by uuid references koinon_private.identities(id),
  reviewed_at timestamptz,
  verification_method text check (verification_method in ('in_person','document_checked')),
  created_at timestamptz not null default now(),
  unique (organization_id,identity_id),
  unique (organization_id,id),
  foreign key (organization_id,invite_id) references public.member_invites(organization_id,id),
  foreign key (organization_id,person_id) references public.people(organization_id,id),
  check ((status='pending' and reviewed_at is null and reviewed_by is null and verification_method is null and person_id is null)
    or (status='rejected' and reviewed_at is not null and reviewed_by is not null and person_id is null)
    or (status='approved' and reviewed_at is not null and reviewed_by is not null and verification_method is not null and person_id is not null))
);
create index member_requests_review_idx on public.member_access_requests(organization_id,created_at) where status='pending';

create table public.member_access (
  organization_id uuid not null references public.organizations(id),
  identity_id uuid not null references koinon_private.identities(id),
  person_id uuid not null,
  approved_request_id uuid not null,
  approved_by uuid not null references koinon_private.identities(id),
  approved_at timestamptz not null default now(),
  revoked_by uuid references koinon_private.identities(id),
  revoked_at timestamptz,
  primary key (organization_id,identity_id),
  unique (organization_id,person_id),
  foreign key (organization_id,person_id) references public.people(organization_id,id),
  foreign key (organization_id,approved_request_id) references public.member_access_requests(organization_id,id),
  check ((revoked_by is null) = (revoked_at is null))
);
create index member_access_identity_idx on public.member_access(identity_id) where revoked_at is null;

create table public.member_access_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  request_id uuid,
  invite_id uuid,
  target_identity_id uuid references koinon_private.identities(id),
  actor_id uuid not null references koinon_private.identities(id),
  action text not null check (action in ('invite_created','invite_revoked','requested','approved','rejected','revoked')),
  created_at timestamptz not null default now(),
  foreign key (organization_id,request_id) references public.member_access_requests(organization_id,id),
  foreign key (organization_id,invite_id) references public.member_invites(organization_id,id)
);
create index member_access_audit_org_idx on public.member_access_audit(organization_id,created_at desc);

alter table public.member_invites enable row level security;
alter table public.member_access_requests enable row level security;
alter table public.member_access enable row level security;
alter table public.member_access_audit enable row level security;
revoke all on public.member_invites,public.member_access_requests,public.member_access,public.member_access_audit from public,anon,authenticated;
grant select on public.member_invites,public.member_access_requests,public.member_access to authenticated;
grant select on public.member_access_audit to authenticated;
create policy member_invites_manager_read on public.member_invites for select to authenticated
  using (koinon_private.has_active_membership(organization_id,'gestor'));
create policy member_requests_own_or_manager on public.member_access_requests for select to authenticated
  using ((identity_id = (select koinon_private.current_identity_id()) and koinon_private.is_non_anonymous())
    or koinon_private.has_active_membership(organization_id,'gestor'));
create policy member_access_manager_read on public.member_access for select to authenticated
  using (koinon_private.has_active_membership(organization_id,'gestor'));
create policy member_audit_manager_read on public.member_access_audit for select to authenticated
  using (koinon_private.has_active_membership(organization_id,'gestor'));

-- The check is intentionally independent of organization_memberships. A member
-- cannot acquire administrative rights through this function.
create function koinon_private.has_member_access(p_organization_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select koinon_private.is_non_anonymous() and exists (
    select 1 from public.member_access a join public.organizations o on o.id=a.organization_id
    join public.people p on (p.organization_id,p.id)=(a.organization_id,a.person_id)
    where a.organization_id=p_organization_id
      and a.identity_id=koinon_private.current_identity_id() and a.revoked_at is null
      and o.status='active' and p.status<>'arquivado')
$$;
revoke all on function koinon_private.has_member_access(uuid) from public,anon;
grant execute on function koinon_private.has_member_access(uuid) to authenticated;

create function public.my_member_churches()
returns table(organization_id uuid,organization_name text,person_name text)
language sql stable security definer set search_path='' as $$
  select a.organization_id,o.name,p.name from public.member_access a
  join public.organizations o on o.id=a.organization_id
  join public.people p on (p.organization_id,p.id)=(a.organization_id,a.person_id)
  where a.identity_id=koinon_private.current_identity_id() and a.revoked_at is null
    and o.status='active' and p.status<>'arquivado' and koinon_private.is_non_anonymous()
  order by o.name
$$;
revoke all on function public.my_member_churches() from public,anon;
grant execute on function public.my_member_churches() to authenticated;

create function public.my_member_access_state()
returns table(organization_name text,access_state text,requested_at timestamptz)
language sql stable security definer set search_path='' as $$
  select o.name,
    case when o.status<>'active' then 'unavailable'
      when a.revoked_at is not null then 'revoked'
      when a.identity_id is not null then 'active'
      else r.status end,
    r.created_at
  from public.member_access_requests r
  join public.organizations o on o.id=r.organization_id
  left join public.member_access a on a.organization_id=r.organization_id and a.identity_id=r.identity_id
  where r.identity_id=koinon_private.current_identity_id() and koinon_private.is_non_anonymous()
  order by r.created_at desc
$$;
revoke all on function public.my_member_access_state() from public,anon;
grant execute on function public.my_member_access_state() to authenticated;

create function public.member_invite_preview(p_slug text)
returns table(organization_name text, expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select o.name,i.expires_at from public.member_invites i
  join public.organizations o on o.id=i.organization_id
  where i.slug=p_slug and i.revoked_at is null and i.expires_at>now() and o.status='active'
    and p_slug ~ '^[A-Za-z0-9_-]{22}$'
$$;
revoke all on function public.member_invite_preview(text) from public;
grant execute on function public.member_invite_preview(text) to anon,authenticated;

create function public.create_member_invite(p_organization_id uuid,p_expires_at timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare v_slug text; v_invite_id uuid;
begin
  if not koinon_private.has_active_membership(p_organization_id,'gestor')
    or p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '30 days' then
    raise exception 'member invite denied';
  end if;
  v_slug:=translate(encode(extensions.gen_random_bytes(16),'base64'),'+/=','-_');
  insert into public.member_invites(organization_id,slug,expires_at,created_by)
    values(p_organization_id,v_slug,p_expires_at,koinon_private.current_identity_id()) returning id into v_invite_id;
  insert into public.member_access_audit(organization_id,invite_id,actor_id,action)
    values(p_organization_id,v_invite_id,koinon_private.current_identity_id(),'invite_created');
  return v_slug;
end$$;
revoke all on function public.create_member_invite(uuid,timestamptz) from public,anon;
grant execute on function public.create_member_invite(uuid,timestamptz) to authenticated;

create function public.revoke_member_invite(p_organization_id uuid,p_invite_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koinon_private.has_active_membership(p_organization_id,'gestor') then raise exception 'member invite denied'; end if;
  update public.member_invites set revoked_at=coalesce(revoked_at,now())
    where organization_id=p_organization_id and id=p_invite_id;
  if not found then raise exception 'member invite not found'; end if;
  insert into public.member_access_audit(organization_id,invite_id,actor_id,action)
    values(p_organization_id,p_invite_id,koinon_private.current_identity_id(),'invite_revoked');
end$$;
revoke all on function public.revoke_member_invite(uuid,uuid) from public,anon;
grant execute on function public.revoke_member_invite(uuid,uuid) to authenticated;

create function public.request_member_access(p_slug text,p_name text)
returns text language plpgsql security definer set search_path='' as $$
declare v_invite public.member_invites%rowtype; v_identity uuid; v_existing text;
begin
  v_identity:=koinon_private.current_identity_id();
  if v_identity is null or not koinon_private.is_non_anonymous()
    or p_slug !~ '^[A-Za-z0-9_-]{22}$'
    or char_length(trim(coalesce(p_name,''))) not between 2 and 160 then
    raise exception 'invalid member request';
  end if;
  select * into v_invite from public.member_invites where slug=p_slug and revoked_at is null
    and expires_at>now() for share;
  if not found or not exists(select 1 from public.organizations where id=v_invite.organization_id and status='active') then
    return 'unavailable';
  end if;
  if exists(select 1 from public.member_access where organization_id=v_invite.organization_id
    and identity_id=v_identity and revoked_at is null) then return 'active'; end if;
  select status into v_existing from public.member_access_requests
    where organization_id=v_invite.organization_id and identity_id=v_identity for update;
  if found then return v_existing; end if;
  insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name)
    values(v_invite.organization_id,v_identity,v_invite.id,trim(p_name))
    on conflict(organization_id,identity_id) do nothing;
  if not found then
    select status into v_existing from public.member_access_requests
      where organization_id=v_invite.organization_id and identity_id=v_identity;
    return v_existing;
  end if;
  insert into public.member_access_audit(organization_id,invite_id,target_identity_id,actor_id,action)
    values(v_invite.organization_id,v_invite.id,v_identity,v_identity,'requested');
  return 'pending';
end$$;
revoke all on function public.request_member_access(text,text) from public,anon;
grant execute on function public.request_member_access(text,text) to authenticated;

create function public.review_member_access(p_request_id uuid,p_decision text,
  p_verification_method text default null,p_person_id uuid default null,p_congregation_id uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare r public.member_access_requests%rowtype; v_actor uuid; v_person uuid; v_collision uuid;
begin
  v_actor:=koinon_private.current_identity_id();
  select * into r from public.member_access_requests where id=p_request_id for update;
  if not found or not koinon_private.has_active_membership(r.organization_id,'gestor')
    or r.identity_id=v_actor then raise exception 'member review denied'; end if;
  if r.status<>'pending' then return r.status; end if;
  if p_decision='rejected' then
    update public.member_access_requests set status='rejected',reviewed_by=v_actor,reviewed_at=now()
      where id=r.id;
    insert into public.member_access_audit(organization_id,request_id,target_identity_id,actor_id,action)
      values(r.organization_id,r.id,r.identity_id,v_actor,'rejected');
    return 'rejected';
  end if;
  if coalesce(p_decision,'')<>'approved' or coalesce(p_verification_method,'') not in ('in_person','document_checked') then
    raise exception 'member verification required'; end if;
  if not exists(select 1 from public.organizations where id=r.organization_id and status='active') then
    raise exception 'organization unavailable'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('signup:'||r.organization_id::text,0));
  if p_person_id is not null then
    select id into v_person from public.people where organization_id=r.organization_id
      and id=p_person_id and status<>'arquivado' for update;
    if v_person is null then raise exception 'person unavailable'; end if;
  else
    if p_congregation_id is null or not exists(select 1 from public.congregations
      where id=p_congregation_id and organization_id=r.organization_id and active) then
      raise exception 'active congregation required'; end if;
    -- A possible match is reviewed by a manager. Creating a second person with
    -- exactly the same name is withheld for manual resolution, not auto-linked.
    select id into v_collision from public.people where organization_id=r.organization_id
      and lower(name)=lower(r.requested_name) and status<>'arquivado' limit 1;
    if v_collision is not null then raise exception 'possible duplicate requires review'; end if;
    insert into public.people(organization_id,congregation_id,name,status)
      values(r.organization_id,p_congregation_id,r.requested_name,'membro') returning id into v_person;
    insert into public.people_audit_log(organization_id,person_id,actor_user_id,action,details)
      values(r.organization_id,v_person,v_actor,'person_created','{"source":"member_review"}'::jsonb);
  end if;
  insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
    values(r.organization_id,r.identity_id,v_person,r.id,v_actor)
    on conflict(organization_id,identity_id) do update set
      person_id=excluded.person_id,approved_request_id=excluded.approved_request_id,
      approved_by=excluded.approved_by,approved_at=now(),revoked_by=null,revoked_at=null;
  update public.member_access_requests set status='approved',person_id=v_person,
    reviewed_by=v_actor,reviewed_at=now(),verification_method=p_verification_method where id=r.id;
  insert into public.member_access_audit(organization_id,request_id,target_identity_id,actor_id,action)
    values(r.organization_id,r.id,r.identity_id,v_actor,'approved');
  return 'approved';
end$$;
revoke all on function public.review_member_access(uuid,text,text,uuid,uuid) from public,anon;
grant execute on function public.review_member_access(uuid,text,text,uuid,uuid) to authenticated;

create function public.revoke_member_access(p_organization_id uuid,p_identity_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koinon_private.has_active_membership(p_organization_id,'gestor')
    or p_identity_id=koinon_private.current_identity_id() then raise exception 'member revocation denied'; end if;
  update public.member_access set revoked_at=coalesce(revoked_at,now()),
    revoked_by=coalesce(revoked_by,koinon_private.current_identity_id())
    where organization_id=p_organization_id and identity_id=p_identity_id;
  if not found then raise exception 'member access not found'; end if;
  insert into public.member_access_audit(organization_id,target_identity_id,actor_id,action)
    values(p_organization_id,p_identity_id,koinon_private.current_identity_id(),'revoked');
end$$;
revoke all on function public.revoke_member_access(uuid,uuid) from public,anon;
grant execute on function public.revoke_member_access(uuid,uuid) to authenticated;
