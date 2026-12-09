-- AUTH-01B.1: curated identity FK migration. Preserve every existing action.
-- DROP/ADD takes an ACCESS EXCLUSIVE table lock; VALIDATE runs in this same
-- migration transaction. Apply only in an isolated stack until rollout review.
do $$
declare
  target record;
  fk record;
  definition text;
  migrated integer := 0;
begin
  for target in
    select * from (values
      ('organization_memberships', 'user_id'),
      ('platform_administrators', 'user_id'),
      ('platform_audit_log', 'actor_user_id'),
      ('platform_audit_log', 'target_user_id'),
      ('people', 'archived_by'),
      ('people_audit_log', 'actor_user_id'),
      ('journeys', 'created_by'),
      ('visits', 'registered_by'),
      ('care_tasks', 'created_by'),
      ('care_journey_history', 'actor_user_id'),
      ('care_task_history', 'actor_user_id'),
      ('connect_conversations', 'user_id'),
      ('connect_pending_actions', 'user_id'),
      ('connect_execution_log', 'actor_user_id'),
      ('connect_manager_links', 'user_id'),
      ('communication_templates', 'created_by'),
      ('communication_templates', 'updated_by'),
      ('communication_template_audit_log', 'actor_user_id'),
      ('communication_automations', 'created_by'),
      ('communication_automations', 'updated_by'),
      ('communication_automation_audit_log', 'actor_user_id')
    ) as expected(table_name, column_name)
  loop
    select c.conname, c.conrelid, pg_get_constraintdef(c.oid) as definition
      into strict fk
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid
      and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.conrelid = format('public.%I', target.table_name)::regclass
      and c.confrelid = 'auth.users'::regclass
      and a.attname = target.column_name
      and cardinality(c.conkey) = 1;

    if position('REFERENCES auth.users(id)' in fk.definition) = 0 then
      raise exception 'Unexpected auth.users FK definition for %.%: %',
        target.table_name, target.column_name, fk.definition;
    end if;
    definition := replace(fk.definition, 'REFERENCES auth.users(id)',
      'REFERENCES koinon_private.identities(id)');
    execute format('alter table %s drop constraint %I', fk.conrelid::regclass, fk.conname);
    execute format('alter table %s add constraint %I %s not valid',
      fk.conrelid::regclass, fk.conname, definition);
    execute format('alter table %s validate constraint %I',
      fk.conrelid::regclass, fk.conname);
    migrated := migrated + 1;
  end loop;

  if migrated <> 21 or exists (
    select 1 from pg_constraint c
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.connamespace = 'public'::regnamespace
  ) then
    raise exception 'Canonical FK inventory mismatch; migrated %', migrated;
  end if;
end;
$$;
