-- PX 06 · bloco 4: excluir ou arquivar automações sem perder histórico nem auditoria.
-- Sem histórico de envio: "excluída" (some da lista). Com histórico: "arquivada" (fica em Arquivadas).
-- Em ambos os casos a linha permanece (auditoria e FKs preservadas), fica inativa e as mensagens pendentes são canceladas, nunca despachadas.
alter table public.communication_automations
  add column archived_at timestamptz,
  add column removal_kind text check (removal_kind in ('deleted', 'archived')),
  add constraint communication_automations_removal_consistent check ((archived_at is null) = (removal_kind is null));

do $$
declare v_name text;
begin
  for v_name in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.communication_automation_audit_log'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%automation_created%'
  loop
    execute format('alter table public.communication_automation_audit_log drop constraint %I', v_name);
  end loop;
end$$;
alter table public.communication_automation_audit_log
  add constraint communication_automation_audit_log_action_check
  check (action in ('automation_created','automation_updated','automation_duplicated','automation_activated','automation_paused','message_cancelled','processor_ran','automation_deleted','automation_archived'));

-- Uma automação removida não pode voltar a ser editada nem ativada (nem por chamadas diretas).
create or replace function koinon_private.guard_removed_automation() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.archived_at is not null then raise exception 'automation removed'; end if;
  return new;
end$$;
create trigger communication_automations_guard_removed before update on public.communication_automations
  for each row execute function koinon_private.guard_removed_automation();

create or replace function koinon_private.remove_flow_automation(p_automation_id uuid, p_organization_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.communication_automations%rowtype;
  v_history boolean; v_cancelled integer; v_kind text; v_actor uuid := koinon_private.current_identity_id();
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select * into a from public.communication_automations
   where id = p_automation_id and organization_id = p_organization_id for update;
  if not found or a.archived_at is not null then raise exception 'automation not found'; end if;
  if exists (select 1 from public.communication_outbox where organization_id = p_organization_id and automation_id = a.id and status = 'processando') then
    raise exception 'automation processing';
  end if;
  -- Pausa primeiro: nada novo é agendado enquanto removemos.
  update public.communication_automations set active = false, updated_by = v_actor, updated_at = now() where id = a.id;
  select exists (select 1 from public.communication_outbox
                  where organization_id = p_organization_id and automation_id = a.id and status not in ('agendada', 'pendente')) into v_history;
  with cancelled as (
    update public.communication_outbox set status = 'cancelada', last_error = 'automation_removed', updated_at = now()
     where organization_id = p_organization_id and automation_id = a.id and status in ('agendada', 'pendente') returning id)
  insert into public.communication_delivery_attempts (organization_id, outbox_id, attempt, outcome)
  select p_organization_id, id, 0, 'cancelled' from cancelled;
  get diagnostics v_cancelled = row_count;
  v_kind := case when v_history then 'archived' else 'deleted' end;
  update public.communication_automations set archived_at = now(), removal_kind = v_kind where id = a.id;
  insert into public.communication_automation_audit_log (organization_id, automation_id, actor_user_id, action, details)
  values (p_organization_id, a.id, v_actor, case when v_history then 'automation_archived' else 'automation_deleted' end,
          jsonb_build_object('cancelled_messages', v_cancelled));
  return jsonb_build_object('outcome', v_kind, 'cancelledMessages', v_cancelled);
end$$;
revoke all on function koinon_private.remove_flow_automation(uuid, uuid) from public, anon;
grant execute on function koinon_private.remove_flow_automation(uuid, uuid) to authenticated;

create or replace function public.remove_flow_automation(p_automation_id uuid, p_organization_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$select koinon_private.remove_flow_automation(p_automation_id, p_organization_id)$$;
revoke all on function public.remove_flow_automation(uuid, uuid) from public, anon;
grant execute on function public.remove_flow_automation(uuid, uuid) to authenticated;
