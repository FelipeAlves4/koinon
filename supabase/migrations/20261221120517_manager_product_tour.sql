-- Reuse the ME 02 per-identity tour table; scope the manager tour to one organization.
create function public.save_manager_tour_progress(
  p_organization_id uuid, p_version integer, p_status text, p_step integer
) returns text language plpgsql security definer set search_path='' as $$
declare v_identity uuid;
begin
  if p_organization_id is null or p_version is null or p_version not between 1 and 1000
    or p_status is null or p_status not in ('active','completed','skipped')
    or p_step is null or p_step not between 0 and 30
    or not koinon_private.has_active_membership(p_organization_id,'gestor')
  then raise exception 'manager tour denied'; end if;
  v_identity := koinon_private.current_identity_id();
  if v_identity is null then raise exception 'manager tour denied'; end if;
  insert into public.member_tour_progress(identity_id,tour_id,version,status,step)
    values(v_identity,'manager-' || p_organization_id::text,p_version,p_status,p_step)
    on conflict(identity_id,tour_id,version) do update
      set status=excluded.status,step=excluded.step,updated_at=now();
  return p_status;
end$$;
revoke all on function public.save_manager_tour_progress(uuid,integer,text,integer) from public,anon;
grant execute on function public.save_manager_tour_progress(uuid,integer,text,integer) to authenticated;
