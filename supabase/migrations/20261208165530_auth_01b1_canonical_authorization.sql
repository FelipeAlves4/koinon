-- AUTH-01B.1: exact, reviewed function inventory. CREATE OR REPLACE preserves
-- each function's signature, owner, search_path and existing EXECUTE grants.
do $$
declare
  target record;
  fn record;
  definition text;
  found_count integer;
begin
  for target in select * from (values
    ('is_non_anonymous',1), ('is_active_organization',1),
    ('has_active_membership',1), ('is_platform_administrator',1),
    ('assign_membership',2), ('create_organization',1),
    ('update_organization',1), ('change_organization_status',1),
    ('save_congregation',1), ('save_person',3),
    ('set_person_archived',2), ('set_communication_consent',1),
    ('start_care_journey',3), ('move_care_journey',4),
    ('save_care_task',3), ('set_care_task_status',1),
    ('record_care_visit',1), ('connect_open',3),
    ('connect_lock_conversation',1), ('connect_prepare',2),
    ('connect_resolve',3), ('connect_reply',1),
    ('connect_receive',4), ('connect_history',4),
    ('connect_request_whatsapp_link',5), ('connect_revoke_whatsapp_link',2),
    ('save_communication_template',4),
    ('duplicate_communication_template',3),
    ('set_communication_template_active',2), ('flow_simulate',1),
    ('save_flow_automation',4), ('duplicate_flow_automation',3),
    ('set_flow_automation_active',2), ('cancel_flow_message',1),
    ('connect_ai_exchange',4), ('record_ai_usage',1),
    ('platform_ai_usage_dashboard',1)
  ) as expected(name, occurrences) loop
    select p.oid, pg_get_functiondef(p.oid) as definition into strict fn
    from pg_proc p
    where p.pronamespace = 'koinon_private'::regnamespace
      and p.proname = target.name;
    definition := fn.definition;
    found_count := (length(definition) - length(replace(definition, 'auth.uid()', '')))
      / length('auth.uid()');
    if found_count <> target.occurrences then
      raise exception 'Unexpected auth.uid() count in %: % vs %',
        target.name, found_count, target.occurrences;
    end if;
    definition := replace(definition, 'auth.uid()',
      'koinon_private.current_identity_id()');
    if target.name = 'assign_membership' then
      if position('from auth.users u where u.id=p_target_user_id' in definition) = 0 then
        raise exception 'Unexpected membership target check';
      end if;
      definition := replace(definition,
        'from auth.users u where u.id=p_target_user_id',
        'from koinon_private.identities u where u.id=p_target_user_id and u.state=''active''');
    end if;
    execute definition;
  end loop;

  if exists (select 1 from pg_proc p
    where p.pronamespace = 'koinon_private'::regnamespace
      and pg_get_functiondef(p.oid) like '%auth.uid()%') then
    raise exception 'Unmigrated private function still uses auth.uid()';
  end if;
end;
$$;

-- These six remaining public policies refer directly to the caller's UUID.
drop policy platform_admin_self_read on public.platform_administrators;
create policy platform_admin_self_read on public.platform_administrators
for select to authenticated using (
  user_id = (select koinon_private.current_identity_id())
  and koinon_private.is_platform_administrator()
);

drop policy own_membership on public.organization_memberships;
create policy own_membership on public.organization_memberships
for select to authenticated using (
  user_id = (select koinon_private.current_identity_id()) and active
  and koinon_private.is_active_organization(organization_id)
  and koinon_private.is_non_anonymous()
);

drop policy connect_conversations_own_read on public.connect_conversations;
create policy connect_conversations_own_read on public.connect_conversations
for select to authenticated using (
  user_id = (select koinon_private.current_identity_id())
  and koinon_private.has_active_membership(organization_id, 'gestor')
);

drop policy connect_messages_own_read on public.connect_messages;
create policy connect_messages_own_read on public.connect_messages
for select to authenticated using (exists (
  select 1 from public.connect_conversations c
  where c.id = conversation_id
    and c.organization_id = connect_messages.organization_id
    and c.user_id = (select koinon_private.current_identity_id())
));

drop policy connect_pending_actions_own_read on public.connect_pending_actions;
create policy connect_pending_actions_own_read on public.connect_pending_actions
for select to authenticated using (
  user_id = (select koinon_private.current_identity_id())
  and koinon_private.has_active_membership(organization_id, 'gestor')
);

drop policy connect_execution_log_own_read on public.connect_execution_log;
create policy connect_execution_log_own_read on public.connect_execution_log
for select to authenticated using (
  actor_user_id = (select koinon_private.current_identity_id())
  and koinon_private.has_active_membership(organization_id, 'gestor')
  and exists (select 1 from public.connect_pending_actions a
    where a.id = pending_action_id
      and a.organization_id = connect_execution_log.organization_id
      and a.user_id = (select koinon_private.current_identity_id()))
);

do $$
begin
  if exists (select 1 from pg_policy p
    where p.polrelid in (select c.oid from pg_class c
      where c.relnamespace = 'public'::regnamespace)
      and (coalesce(pg_get_expr(p.polqual,p.polrelid),'') like '%auth.uid()%'
        or coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') like '%auth.uid()%')) then
    raise exception 'Unmigrated public policy still uses auth.uid()';
  end if;
end;
$$;
