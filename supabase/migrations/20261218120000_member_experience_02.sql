-- ME 02: per-identity, versioned community tour state. No People or pastoral data.
create table public.member_tour_progress (
  identity_id uuid not null references koinon_private.identities(id),
  tour_id text not null check (tour_id ~ '^[a-z][a-z0-9-]{1,63}$'),
  version smallint not null check (version between 1 and 1000),
  status text not null check (status in ('active','completed','skipped')),
  step smallint not null check (step between 0 and 30),
  updated_at timestamptz not null default now(),
  primary key (identity_id,tour_id,version)
);
alter table public.member_tour_progress enable row level security;
revoke all on public.member_tour_progress from public,anon,authenticated;
grant select on public.member_tour_progress to authenticated;
create policy member_tour_own_read on public.member_tour_progress for select to authenticated
  using (identity_id=(select koinon_private.current_identity_id()) and koinon_private.is_non_anonymous());

create function public.save_member_tour_progress(p_tour_id text,p_version smallint,p_status text,p_step smallint)
returns text language plpgsql security definer set search_path='' as $$
declare v_identity uuid;
begin
  v_identity:=koinon_private.current_identity_id();
  if v_identity is null or not koinon_private.is_non_anonymous()
    or p_tour_id is null or p_tour_id !~ '^[a-z][a-z0-9-]{1,63}$'
    or p_version is null or p_version not between 1 and 1000
    or p_status is null or p_status not in ('active','completed','skipped')
    or p_step is null or p_step not between 0 and 30
    or not exists (
      select 1 from public.member_access a where a.identity_id=v_identity
        and koinon_private.has_member_access(a.organization_id)
    ) then raise exception 'member tour denied'; end if;
  insert into public.member_tour_progress(identity_id,tour_id,version,status,step)
    values(v_identity,p_tour_id,p_version,p_status,p_step)
    on conflict(identity_id,tour_id,version) do update
      set status=excluded.status,step=excluded.step,updated_at=now();
  return p_status;
end$$;
revoke all on function public.save_member_tour_progress(text,smallint,text,smallint) from public,anon;
grant execute on function public.save_member_tour_progress(text,smallint,text,smallint) to authenticated;
