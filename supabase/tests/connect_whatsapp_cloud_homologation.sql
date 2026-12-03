-- Execute after applying 20261203200805_connect_whatsapp_cloud.sql in a disposable homologation project.
-- The transaction leaves no persistent fixture data.
begin;
select has_table_privilege('authenticated','public.connect_whatsapp_events','select')=false as events_are_not_directly_readable;
select has_table_privilege('authenticated','public.connect_manager_links','select')=false as link_hashes_are_not_directly_readable;
select has_function_privilege('anon','public.connect_whatsapp_ingest(text,text,text,text,text,text,text)','execute') as narrow_ingress_is_available;
select has_function_privilege('authenticated','public.connect_whatsapp_ingest(text,text,text,text,text,text,text)','execute')=false as browser_cannot_call_ingress;
select has_function_privilege('authenticated','public.connect_request_whatsapp_link(uuid,text,text)','execute') as manager_link_request_is_available;
-- Configure a fixture integration with a test-only ingress hash and invoke connect_whatsapp_ingest twice
-- with the same external id: exactly one connect_whatsapp_events row must exist. Then revoke the linked
-- manager membership and assert the next event is recorded as failed with link_permission_revoked.
rollback;
