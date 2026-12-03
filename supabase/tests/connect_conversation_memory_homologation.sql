-- Execute after reviewing/applying 20261203191942_connect_conversation_memory.sql in homologation.
-- No test data persists.
begin;

select column_name from information_schema.columns where table_schema='public' and table_name='connect_conversations' and column_name in ('channel','context','last_message_at') order by column_name;
select column_name from information_schema.columns where table_schema='public' and table_name='connect_messages' and column_name='metadata';
select relrowsecurity from pg_class where oid='public.connect_manager_links'::regclass;

-- Under an authenticated manager session, verify RLS separately:
-- select * from public.connect_manager_links where organization_id=:'other_org'; -- must return no rows
-- insert into public.connect_manager_links(organization_id,user_id,provider,phone_hash,verification_hash,expires_at)
-- values (:'org_a', :'manager_a', 'whatsapp_cloud', 'hash', 'one-time-hash', now()+interval '10 minutes');
-- update public.connect_manager_links set revoked_at=now() where user_id=:'manager_a';

rollback;
