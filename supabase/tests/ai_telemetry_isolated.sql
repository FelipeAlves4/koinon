-- Run only against the disposable PostgreSQL created by the CI job.
insert into koinon_private.connect_ai_signing_keys(singleton,secret)
 values(true,'isolated-memory-secret-32-characters-minimum');
insert into koinon_private.ai_telemetry_signing_keys(singleton,secret)
 values(true,'isolated-telemetry-secret-32-characters-minimum');

set role authenticated;
set request.jwt.claim.sub='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
declare v_org uuid:='11111111-1111-4111-8111-111111111111';
 v_user text:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 v_req uuid:='33333333-3333-4333-8333-333333333333';
 v_payload text:='{"provider":"mock","model":"connect-mock","rulebook_version":null,"input_tokens":null,"output_tokens":null,"thinking_tokens":null,"cached_tokens":null,"provider_total_tokens":null,"calculated_total_tokens":null,"latency_ms":0,"model_calls":2,"tools":["get_monthly_visitors"],"status":"success","error_code":null,"estimated_cost":null,"currency":null,"pricing_version":null,"pricing_effective_date":null,"mode":"mock"}';
 v_message text:=''; v_part text; v_sig text; v_result boolean; v_dashboard jsonb;
 v_conflict_payload text; v_conflict_message text:=''; v_conflict_sig text;
begin
 foreach v_part in array array[v_org::text,v_user,v_req::text,v_payload] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-telemetry-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 select public.record_ai_usage(v_org,v_req,v_payload,v_sig) into v_result;
 if v_result is not true then raise exception 'first event not persisted';end if;
 select public.record_ai_usage(v_org,v_req,v_payload,v_sig) into v_result;
 if v_result is not false then raise exception 'duplicate event inserted';end if;
 v_conflict_payload:=replace(v_payload,'"model_calls":2','"model_calls":1');
 foreach v_part in array array[v_org::text,v_user,v_req::text,v_conflict_payload] loop
  v_conflict_message:=v_conflict_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_conflict_sig:=encode(extensions.hmac(convert_to(v_conflict_message,'UTF8'),
  convert_to('isolated-telemetry-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 begin
  perform public.record_ai_usage(v_org,v_req,v_conflict_payload,v_conflict_sig);
  raise exception 'conflicting duplicate accepted';
 exception when others then
  if sqlerrm<>'telemetry request conflict' then raise;end if;
 end;
 begin
  perform public.record_ai_usage('22222222-2222-4222-8222-222222222222',v_req,v_payload,v_sig);
  raise exception 'cross-tenant usage was accepted';
 exception when others then
  if sqlerrm='cross-tenant usage was accepted' then raise;end if;
 end;
 begin
  perform public.record_ai_usage(v_org,gen_random_uuid(),v_payload,repeat('0',64));
  raise exception 'unsigned usage was accepted';
 exception when others then
  if sqlerrm='unsigned usage was accepted' then raise;end if;
 end;
 if (select count(*) from public.ai_usage_events)<>0 then
  raise exception 'manager can read global usage';end if;
 begin
  perform secret from koinon_private.ai_telemetry_signing_keys;
  raise exception 'telemetry secret readable';
 exception when insufficient_privilege then null;
 end;
 begin
  insert into public.ai_usage_events(organization_id,request_id,model_calls,status,mode)
   values(v_org,gen_random_uuid(),0,'success','mock');
  raise exception 'direct usage insert allowed';
 exception when insufficient_privilege then null;
 end;
 begin
  select public.platform_ai_usage_dashboard(current_date-30,current_date) into v_dashboard;
  raise exception 'manager read global dashboard';
 exception when others then
  if sqlerrm='manager read global dashboard' then raise;end if;
 end;
end$$;

do $$
declare v_org uuid:='11111111-1111-4111-8111-111111111111';
 v_user text:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 v_req uuid:='44444444-4444-4444-8444-444444444444';
 v_answer text:='4 visitantes neste mês.';v_question text:='Quantos visitantes?';
 v_message text:='';v_part text;v_sig text;v_first jsonb;v_again jsonb;
begin
 foreach v_part in array array[v_org::text,v_user,v_req::text,'',v_question,v_answer] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-memory-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 select public.connect_ai_exchange(v_org,null,v_req,v_question,v_answer,v_sig) into v_first;
 select public.connect_ai_exchange(v_org,null,v_req,v_question,v_answer,v_sig) into v_again;
 if v_first<>v_again then raise exception 'AI replay changed';end if;
 if (select count(*) from public.connect_messages where conversation_id=(v_first->>'conversation_id')::uuid)<>2
  then raise exception 'AI replay duplicated messages';end if;
 begin
  perform public.connect_ai_exchange(v_org,null,gen_random_uuid(),v_question,v_answer,v_sig);
  raise exception 'forged assistant answer accepted';
 exception when others then
  if sqlerrm='forged assistant answer accepted' then raise;end if;
 end;
 begin
  perform secret from koinon_private.connect_ai_signing_keys;
  raise exception 'memory secret readable';
 exception when insufficient_privilege then null;
 end;
 -- A pipe-delimited signature would let A|B + C collide with A + B|C.
 v_req:='66666666-6666-4666-8666-666666666666';
 v_message:='';
 foreach v_part in array array[v_org::text,v_user,v_req::text,'','A|B','C'] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-memory-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 begin
  perform public.connect_ai_exchange(v_org,null,v_req,'A','B|C',v_sig);
  raise exception 'ambiguous signature accepted';
 exception when others then
  if sqlerrm='ambiguous signature accepted' then raise;end if;
 end;
end$$;

reset role;
insert into public.connect_pending_actions(organization_id,conversation_id,user_id,status,expires_at)
select organization_id,conversation_id,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','pending',
 now()+interval '10 minutes' from public.connect_messages
where external_message_id='44444444-4444-4444-8444-444444444444';
set request.jwt.claim.sub='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
set role authenticated;
do $$
declare v_org uuid:='11111111-1111-4111-8111-111111111111';
 v_user text:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 v_req uuid:='77777777-7777-4777-8777-777777777777';
 v_conversation uuid;v_message text:='';v_part text;v_sig text;
begin
 select conversation_id into v_conversation from public.connect_messages
 where external_message_id='44444444-4444-4444-8444-444444444444';
 foreach v_part in array array[v_org::text,v_user,v_req::text,v_conversation::text,'read','answer'] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-memory-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 begin
  perform public.connect_ai_exchange(v_org,v_conversation,v_req,'read','answer',v_sig);
  raise exception 'pending confirmation bypassed';
 exception when others then
  if sqlerrm='pending confirmation bypassed' then raise;end if;
 end;
end$$;
reset role;
set request.jwt.claim.sub='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set role authenticated;
do $$
declare v_org uuid:='22222222-2222-4222-8222-222222222222';
 v_user text:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 v_req uuid:='55555555-5555-4555-8555-555555555555';
 v_payload text:='{"provider":"gemini","model":"approved-model","rulebook_version":"v2","input_tokens":10,"output_tokens":10,"thinking_tokens":null,"cached_tokens":null,"provider_total_tokens":20,"calculated_total_tokens":20,"latency_ms":42,"model_calls":1,"tools":[],"status":"error","error_code":"provider_unavailable","estimated_cost":"0.00010000","currency":"BRL","pricing_version":"reviewed-v1","pricing_effective_date":"2026-12-05","mode":"real"}';
 v_message text:='';v_part text;v_sig text;
begin
 foreach v_part in array array[v_org::text,v_user,v_req::text,v_payload] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-telemetry-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 if not public.record_ai_usage(v_org,v_req,v_payload,v_sig) then
  raise exception 'second tenant event not persisted';end if;
 if (select count(*) from public.ai_usage_events)<>0 then
  raise exception 'second tenant can read usage';end if;
end$$;
reset role;
set request.jwt.claim.sub='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
set role authenticated;
do $$
declare v_dashboard jsonb;
begin
 if (select count(*) from public.ai_usage_events)<>2 then
  raise exception 'platform administrator cannot read usage';end if;
 select public.platform_ai_usage_dashboard(current_date-30,current_date) into v_dashboard;
 if (v_dashboard->'summary'->>'requests')::integer<>2
  or (v_dashboard->'summary'->>'mock_requests')::integer<>1
  or (v_dashboard->'summary'->>'real_requests')::integer<>1
  or jsonb_array_length(v_dashboard->'organizations')<>2 then
  raise exception 'dashboard aggregation failed';end if;
 select public.platform_ai_usage_dashboard(current_date-30,current_date,
  '11111111-1111-4111-8111-111111111111') into v_dashboard;
 if (v_dashboard->'summary'->>'requests')::integer<>1 then
  raise exception 'organization filter failed';end if;
 select public.platform_ai_usage_dashboard(current_date-30,current_date,
  null,'gemini','approved-model','error') into v_dashboard;
 if (v_dashboard->'summary'->>'requests')::integer<>1
  or v_dashboard->'summary'->>'estimated_cost'<>'0.00010000' then
  raise exception 'provider, model, status or cost aggregation failed';end if;
end$$;
reset role;
do $$ begin
 if (select count(*) from public.platform_audit_log where action='ai_metrics_viewed')<>3 then
  raise exception 'admin view was not audited';end if;
end$$;
do $$ begin
 if has_function_privilege('authenticated','koinon_private.prune_ai_usage()','EXECUTE') then
  raise exception 'client can prune telemetry';end if;
 insert into public.ai_usage_events(organization_id,request_id,payload_hash,model_calls,status,mode,
  retention_until) values('11111111-1111-4111-8111-111111111111',
  '88888888-8888-4888-8888-888888888888',decode(repeat('0',64),'hex'),0,'error','mock',
  now()-interval '1 second');
 if koinon_private.prune_ai_usage()<>1 then raise exception 'expired event not pruned';end if;
 if (select count(*) from public.ai_usage_events)<>2 then
  raise exception 'unexpired usage removed';end if;
end$$;
