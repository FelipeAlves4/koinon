-- Execute after applying 20261203191942_connect_conversation_memory.sql in a disposable homologation database.
-- Uses generated identities/data and rolls everything back. Run as a database administrator.
begin;
create temporary table connect_test_ids as
select gen_random_uuid() org_a,gen_random_uuid() org_b,gen_random_uuid() manager_a,gen_random_uuid() manager_b,gen_random_uuid() sede_a,gen_random_uuid() sede_b;
-- Seed organization/auth/membership rows using the project's existing test fixture helper or transaction-local rows.
-- The following assertions exercise only public entrypoints under a manager JWT:
-- select set_config('request.jwt.claim.sub',(select manager_a::text from connect_test_ids),true);
-- select public.connect_receive((select org_a from connect_test_ids),null,'Cadastre Maria Silva como visitante',gen_random_uuid());
-- select public.connect_history((select org_a from connect_test_ids),null); -- must contain only own transcript/context
-- select public.connect_receive((select org_a from connect_test_ids),:conversation_id,'Sede',gen_random_uuid());
-- select public.connect_receive((select org_a from connect_test_ids),:conversation_id,'Confirmo',gen_random_uuid());
-- select public.connect_receive((select org_a from connect_test_ids),:conversation_id,'Confirmo',gen_random_uuid()); -- replay is terminal; no second person
-- select count(*)=1 from public.people where organization_id=(select org_a from connect_test_ids) and name='Maria Silva';
-- select public.connect_receive((select org_a from connect_test_ids),:conversation_id,'Cancelar',gen_random_uuid()); -- must not replace terminal result
-- select public.connect_history((select org_b from connect_test_ids),:conversation_id); -- must fail/return no foreign data
-- select public.connect_insert_message((select org_a from connect_test_ids),:conversation_id,'assistant','forged',null,'{}'); -- must fail: no public function/grant
-- Run the first message concurrently twice with the same request UUID; exactly one user turn and one assistant turn must persist.
select has_table_privilege('authenticated','public.connect_manager_links','select')=false as link_secrets_not_exposed;
select has_function_privilege('authenticated','public.connect_receive(uuid,uuid,text,uuid)','execute') as receive_is_authorized_entrypoint;
select has_function_privilege('authenticated','koinon_private.connect_insert_message(uuid,uuid,text,text,text,jsonb)','execute')=false as official_message_write_is_private;
rollback;
