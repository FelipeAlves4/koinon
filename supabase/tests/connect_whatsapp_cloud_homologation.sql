-- Execute after applying 20261203200805_connect_whatsapp_cloud.sql in a disposable homologation project.
-- Replace the psql variables with disposable fixture ids from the project helper.
-- The transaction leaves no persistent fixture data.
begin;
do $$
begin
 if has_table_privilege('authenticated','public.connect_whatsapp_events','select') then raise exception 'events must not be directly readable'; end if;
 if has_table_privilege('authenticated','public.connect_manager_links','select') then raise exception 'link hashes must not be readable'; end if;
 if has_table_privilege('authenticated','public.connect_whatsapp_outbox','select') then raise exception 'outbox must not be directly readable'; end if;
 if has_function_privilege('authenticated','public.connect_whatsapp_ingest(text,text,text,text,text,text,text)','execute') then raise exception 'browser role cannot call ingress'; end if;
 if has_function_privilege('anon','koinon_private.connect_whatsapp_process(uuid,text)','execute') then raise exception 'private worker cannot be callable'; end if;
 if not has_function_privilege('authenticated','public.connect_request_whatsapp_link(uuid,text,text)','execute') then raise exception 'manager link entrypoint missing'; end if;
 if to_regclass('public.connect_whatsapp_outbox') is null or to_regclass('public.connect_agent_usage') is null then raise exception 'durable queue or usage ledger missing'; end if;
end $$;
-- Functional fixture recipe (all ids are synthetic and must belong to a disposable project):
-- 1. Enable an integration whose config has phone_number_id and sha256(test_ingress_token).
-- 2. Create an already-used manager link for :manager_id with sha256(:phone), then call
--    public.connect_whatsapp_ingest(:phone_number_id,'msg-1',sha256(:phone),'text',
--    'Cadastre Maria Silva como visitante',null,sha256(:test_ingress_token)) twice.
-- 3. Assert exactly one event exists, call public.connect_whatsapp_process_external('msg-1',...),
--    and assert one conversation turn plus one queued outbox response ('Em qual congregação?').
-- 4. Repeat with 'Sede' and 'Confirmo'; assert one person, one executed pending action, one
--    execution log and exactly three outbox rows. Reprocess 'Confirmo' and assert person count stays one.
-- 5. Revoke organization_memberships.active for :manager_id, ingest 'msg-4', process it and assert
--    error_code='link_permission_revoked'. Finally submit a delivery-only webhook status and assert it
--    changes only the matching outbox record, never an inbound event.
rollback;
