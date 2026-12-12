-- RC1 hotfix: a revoked member could never get access back.
-- Root cause: revoke_member_access only stamps member_access.revoked_at; the original
-- request stays 'approved', so review_member_access returns early ("not pending") and
-- request_member_access returns the stale 'approved'. No function cleared revoked_at.
-- Fix: an explicit, manager-only, audited reactivation of the SAME member_access row
-- (same identity, same person, same history). No RLS or grant is weakened.

alter table public.member_access_audit drop constraint member_access_audit_action_check;
alter table public.member_access_audit add constraint member_access_audit_action_check
  check (action in ('invite_created','invite_revoked','requested','approved','rejected','revoked','reactivated'));

create function public.reactivate_member_access(p_organization_id uuid,p_identity_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not koinon_private.has_active_membership(p_organization_id,'gestor')
    or p_identity_id=koinon_private.current_identity_id() then raise exception 'member reactivation denied'; end if;
  if not exists(select 1 from public.organizations where id=p_organization_id and status='active') then
    raise exception 'organization unavailable'; end if;
  perform 1 from public.member_access a
    join public.people p on (p.organization_id,p.id)=(a.organization_id,a.person_id)
    where a.organization_id=p_organization_id and a.identity_id=p_identity_id
      and a.revoked_at is not null and p.status<>'arquivado' for update of a;
  if not found then raise exception 'member access not reactivable'; end if;
  update public.member_access set revoked_at=null,revoked_by=null
    where organization_id=p_organization_id and identity_id=p_identity_id;
  insert into public.member_access_audit(organization_id,target_identity_id,actor_id,action)
    values(p_organization_id,p_identity_id,koinon_private.current_identity_id(),'reactivated');
end$$;
revoke all on function public.reactivate_member_access(uuid,uuid) from public,anon;
grant execute on function public.reactivate_member_access(uuid,uuid) to authenticated;

-- A revoked member who reopens the invitation is told the truth ('revoked') instead of the
-- stale request status, and cannot self-reactivate: only a manager can.
create or replace function public.request_member_access(p_slug text,p_name text)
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
  if exists(select 1 from public.member_access where organization_id=v_invite.organization_id
    and identity_id=v_identity and revoked_at is not null) then return 'revoked'; end if;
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
