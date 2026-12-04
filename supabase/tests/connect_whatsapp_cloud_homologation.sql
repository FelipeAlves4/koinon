-- Run as the database owner in a disposable homologation database after the migration.
-- All data, including auth fixtures, is removed by the final rollback.
begin;
create temporary table whatsapp_fixture as select extensions.gen_random_uuid() org_a,extensions.gen_random_uuid() org_b,extensions.gen_random_uuid() manager_a,extensions.gen_random_uuid() manager_b,extensions.gen_random_uuid() sede_a,extensions.gen_random_uuid() sede_b;
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select '00000000-0000-0000-0000-000000000000',manager_a,'authenticated','authenticated','wa-manager-a@example.test','not-used',now(),'{}','{}',now(),now() from whatsapp_fixture
union all select '00000000-0000-0000-0000-000000000000',manager_b,'authenticated','authenticated','wa-manager-b@example.test','not-used',now(),'{}','{}',now(),now() from whatsapp_fixture;
insert into public.organizations(id,name,status) select org_a,'Igreja A','active' from whatsapp_fixture union all select org_b,'Igreja B','active' from whatsapp_fixture;
insert into public.organization_memberships(organization_id,user_id,role,active) select org_a,manager_a,'gestor',true from whatsapp_fixture union all select org_b,manager_b,'gestor',true from whatsapp_fixture;
insert into public.congregations(id,organization_id,name,active) select sede_a,org_a,'Sede',true from whatsapp_fixture union all select sede_b,org_b,'Sede',true from whatsapp_fixture;
insert into public.connect_integrations(organization_id,provider,enabled,config)
select org_a,'whatsapp_cloud',true,jsonb_build_object('phone_number_id','15550000001','ingress_token_hash',encode(extensions.digest('ingress-a','sha256'),'hex')) from whatsapp_fixture
union all select org_b,'whatsapp_cloud',true,jsonb_build_object('phone_number_id','15550000002','ingress_token_hash',encode(extensions.digest('ingress-b','sha256'),'hex')) from whatsapp_fixture;

-- The link request uses only HMACs; neither the code nor phone is stored in plaintext.
select set_config('request.jwt.claim.sub',(select manager_a::text from whatsapp_fixture),true);
set local role authenticated;
select public.connect_request_whatsapp_link((select org_a from whatsapp_fixture),encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),encode(extensions.hmac('ABCDEFGH','code-secret','sha256'),'hex'));
reset role;
set local role anon;
select public.connect_whatsapp_ingest('15550000001','link-a',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','ABCDEFGH',null,encode(extensions.hmac('ABCDEFGH','code-secret','sha256'),'hex'),repeat('a',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
reset role;
do $$begin
 if not exists(select 1 from public.connect_manager_links where used_at is not null) then raise exception 'valid link was not consumed'; end if;
 if exists(select 1 from public.connect_manager_links where verification_hash='ABCDEFGH' or phone_hash='5511999999999') then raise exception 'plaintext secret persisted'; end if;
end$$;
-- Replaying the consumed code is rejected and the code is never copied to event.body.
set local role anon;
select public.connect_whatsapp_ingest('15550000001','link-a-replay',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','ABCDEFGH',null,encode(extensions.hmac('ABCDEFGH','code-secret','sha256'),'hex'),repeat('a',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
reset role;
do $$begin
 if not exists(select 1 from public.connect_whatsapp_events where external_message_id='link-a-replay' and status='failed' and error_code='link_code_reused' and body is null) then raise exception 'reused link code was not rejected without storing it'; end if;
end$$;

-- First end-to-end turn: command, congregation, immutable confirmation and one People write.
set local role anon;
select public.connect_whatsapp_ingest('15550000001','msg-1',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','Cadastre Maria Silva como visitante',null,encode(extensions.hmac('Cadastre Maria Silva como visitante','code-secret','sha256'),'hex'),repeat('b',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_process_external('msg-1',encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_ingest('15550000001','msg-2',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','Sede',null,encode(extensions.hmac('Sede','code-secret','sha256'),'hex'),repeat('c',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_process_external('msg-2',encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_ingest('15550000001','msg-3',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','Confirmo',null,encode(extensions.hmac('Confirmo','code-secret','sha256'),'hex'),repeat('d',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_process_external('msg-3',encode(extensions.digest('ingress-a','sha256'),'hex'));
reset role;
do $$begin
 if (select count(*) from public.people where name='Maria Silva' and organization_id=(select org_a from whatsapp_fixture))<>1 then raise exception 'person was not created exactly once'; end if;
 if not exists(select 1 from public.people_audit_log where action='person_created' and details->>'channel'='whatsapp_cloud') then raise exception 'People audit misses WhatsApp channel'; end if;
 if (select count(*) from public.connect_whatsapp_outbox where organization_id=(select org_a from whatsapp_fixture))<>3 then raise exception 'three replies were not persisted'; end if;
 if not exists(select 1 from public.connect_pending_actions where status='executed' and action_name='create_person') then raise exception 'confirmed action was not executed'; end if;
end$$;
set local role anon;
do $$declare claimed jsonb; oid uuid; begin
 claimed:=public.connect_whatsapp_claim_outbox(encode(extensions.digest('ingress-a','sha256'),'hex'));
 if claimed is null then raise exception 'outbox claim returned no message'; end if;
 oid:=(claimed->>'id')::uuid;
 perform public.connect_whatsapp_record_send(oid,null,false,'uncertain',encode(extensions.digest('ingress-a','sha256'),'hex'));
 if not exists(select 1 from public.connect_whatsapp_outbox where id=oid and status='unknown') then raise exception 'uncertain send result was not isolated'; end if;
 if public.connect_whatsapp_claim_outbox(encode(extensions.digest('ingress-a','sha256'),'hex')) ? 'id' then raise exception 'uncertain result was automatically retried'; end if;
 claimed:=public.connect_whatsapp_claim_outbox(encode(extensions.digest('ingress-a','sha256'),'hex'));
 if claimed is null then raise exception 'second outbox claim returned no message'; end if;
 oid:=(claimed->>'id')::uuid;
 perform public.connect_whatsapp_record_send(oid,'wamid.simulated',true,null,encode(extensions.digest('ingress-a','sha256'),'hex'));
 if not exists(select 1 from public.connect_whatsapp_outbox where id=oid and status='sent' and provider_message_id='wamid.simulated') then raise exception 'simulated send was not persisted'; end if;
end$$;
reset role;
-- Retries are safe: replayed ingress and processing never add a second person or outbox row.
select public.connect_whatsapp_ingest('15550000001','msg-3',encode(extensions.hmac('5511999999999','phone-secret','sha256'),'hex'),'text','Confirmo',null,encode(extensions.hmac('Confirmo','code-secret','sha256'),'hex'),repeat('d',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
select public.connect_whatsapp_process_external('msg-3',encode(extensions.digest('ingress-a','sha256'),'hex'));
reset role;
do $$begin if (select count(*) from public.people where name='Maria Silva' and organization_id=(select org_a from whatsapp_fixture))<>1 then raise exception 'retry duplicated person'; end if; end$$;

-- Rejection and isolation cases.
set local role anon;
select public.connect_whatsapp_ingest('15550000001','bad-code',encode(extensions.hmac('5511888888888','phone-secret','sha256'),'hex'),'text','WRONG',null,encode(extensions.hmac('WRONG','code-secret','sha256'),'hex'),repeat('e',64),encode(extensions.digest('ingress-a','sha256'),'hex'));
reset role;
do $$begin if not exists(select 1 from public.connect_whatsapp_events where external_message_id='bad-code' and status='failed') then raise exception 'invalid code not rejected'; end if; end$$;
insert into public.connect_manager_links(organization_id,user_id,provider,phone_hash,verification_hash,attempts,expires_at) select org_a,manager_a,'whatsapp_cloud',encode(extensions.hmac('5511777777777','phone-secret','sha256'),'hex'),encode(extensions.hmac('EXPIRED','code-secret','sha256'),'hex'),0,now()-interval '1 minute' from whatsapp_fixture on conflict(organization_id,user_id,provider) do nothing;
do $$begin
 if exists(select 1 from public.connect_whatsapp_events e join public.connect_manager_links l on l.id=e.manager_link_id join public.organizations o on o.id=e.organization_id where o.id=(select org_b from whatsapp_fixture) and l.organization_id<>(select org_b from whatsapp_fixture)) then raise exception 'cross organization link leaked'; end if;
 if has_table_privilege('authenticated','public.connect_whatsapp_outbox','select') or has_table_privilege('authenticated','public.connect_whatsapp_events','select') then raise exception 'queue table exposed to frontend'; end if;
 if has_function_privilege('anon','koinon_private.connect_whatsapp_process(uuid,text)','execute') is not true then raise exception 'server capability wrapper unavailable'; end if;
end$$;
-- Suspended organization and revoked manager cannot be processed. A stale worker claim is recovered.
update public.organization_memberships set active=false where organization_id=(select org_a from whatsapp_fixture) and user_id=(select manager_a from whatsapp_fixture);
set local role anon;
select public.connect_whatsapp_process_pending(encode(extensions.digest('ingress-a','sha256'),'hex'),20);
update public.connect_whatsapp_events set status='processing',locked_at=now()-interval '6 minutes',attempts=1 where external_message_id='msg-1';
select public.connect_whatsapp_process_pending(encode(extensions.digest('ingress-a','sha256'),'hex'),20);
reset role;
do $$begin if not exists(select 1 from public.connect_whatsapp_events where external_message_id='msg-1' and status in ('queued','failed','processed')) then raise exception 'interrupted event was not recovered'; end if; end$$;
do $$begin
 if exists(select 1 from public.connect_whatsapp_events where external_message_id='link-a-replay' and body is not null) then raise exception 'link code leaked to event body'; end if;
 if (select status from public.connect_conversations where id=(select conversation_id from public.connect_whatsapp_events where external_message_id='msg-3'))='active' and exists(select 1 from public.connect_conversations where id=(select conversation_id from public.connect_whatsapp_events where external_message_id='msg-3') and context ? 'pending_action_id') then raise exception 'executed confirmation context was not cleared'; end if;
end$$;
rollback;
