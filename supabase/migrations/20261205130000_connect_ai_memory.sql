-- Local-only. Provision the signing key through a privileged local SQL session.
create extension if not exists pgcrypto with schema extensions;
create table koinon_private.connect_ai_signing_keys (
 singleton boolean primary key default true check(singleton),
 secret text not null check(octet_length(secret)>=32),
 rotated_at timestamptz not null default now()
);
alter table koinon_private.connect_ai_signing_keys enable row level security;
revoke all on koinon_private.connect_ai_signing_keys from public,anon,authenticated;

create function koinon_private.connect_ai_exchange(
 p_organization_id uuid, p_conversation_id uuid, p_request_id uuid,
 p_message text, p_answer text, p_signature text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_secret text; v_payload text:=''; v_expected bytea; v_given bytea;
 v_field text; v_diff integer:=0; v_index integer;
 v_conversation uuid; v_existing record; v_reply record;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_request_id is null or char_length(trim(coalesce(p_message,''))) not between 1 and 2000
    or char_length(trim(coalesce(p_answer,''))) not between 1 and 2000 then
  raise exception 'invalid AI exchange';
 end if;
 select secret into v_secret from koinon_private.connect_ai_signing_keys where singleton=true;
 if v_secret is null then raise exception 'AI memory is not configured';end if;
 foreach v_field in array array[p_organization_id::text,auth.uid()::text,p_request_id::text,
   coalesce(p_conversation_id::text,''),trim(p_message),trim(p_answer)] loop
  v_payload:=v_payload||pg_catalog.octet_length(pg_catalog.convert_to(v_field,'UTF8'))::text||':'||v_field;
 end loop;
 if p_signature is null or p_signature !~ '^[0-9a-f]{64}$' then
  raise exception 'invalid AI signature';end if;
 v_expected:=extensions.hmac(pg_catalog.convert_to(v_payload,'UTF8'),
   pg_catalog.convert_to(v_secret,'UTF8'),'sha256');
 v_given:=pg_catalog.decode(p_signature,'hex');
 for v_index in 0..31 loop
  v_diff:=v_diff | (pg_catalog.get_byte(v_expected,v_index) # pg_catalog.get_byte(v_given,v_index));
 end loop;
 if v_diff<>0 then raise exception 'invalid AI signature';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text||':request:'||p_request_id::text,0));
 select m.content,m.conversation_id,c.user_id into v_existing
 from public.connect_messages m join public.connect_conversations c
 on c.organization_id=m.organization_id and c.id=m.conversation_id
 where m.organization_id=p_organization_id and m.external_message_id=p_request_id::text;
 if found then
  if v_existing.user_id<>auth.uid() or v_existing.content<>trim(p_message)
   or (p_conversation_id is not null and p_conversation_id<>v_existing.conversation_id)
   then raise exception 'request conflict';end if;
  select m.content into v_reply from public.connect_messages m
  where m.organization_id=p_organization_id and m.conversation_id=v_existing.conversation_id
   and m.role='assistant' and m.metadata->>'in_reply_to'=p_request_id::text
  order by m.turn_order desc limit 1;
  if not found then raise exception 'incomplete prior turn';end if;
  return jsonb_build_object('conversation_id',v_existing.conversation_id,'text',v_reply.content,'status','answered');
 end if;
 if p_conversation_id is null then
  v_conversation:=koinon_private.connect_open(p_organization_id);
 else
  v_conversation:=p_conversation_id;
  perform koinon_private.connect_lock_conversation(p_organization_id,v_conversation);
 end if;
 if exists(select 1 from public.connect_pending_actions where organization_id=p_organization_id
   and conversation_id=v_conversation and user_id=auth.uid() and status='pending' and expires_at>now())
   then raise exception 'pending confirmation requires deterministic flow';end if;
 if (select count(*) from public.connect_messages where organization_id=p_organization_id
   and conversation_id=v_conversation and role='user' and created_at>now()-interval '1 minute')>=30
   or (select count(*) from public.connect_messages where organization_id=p_organization_id
   and conversation_id=v_conversation)>=498 then raise exception 'conversation limit';end if;
 perform koinon_private.connect_insert_message(p_organization_id,v_conversation,'user',
   trim(p_message),p_request_id::text,'{}'::jsonb);
 perform koinon_private.connect_insert_message(p_organization_id,v_conversation,'assistant',
   trim(p_answer),null,jsonb_build_object('in_reply_to',p_request_id::text,'source','ai_gateway'));
 update public.connect_conversations set last_message_at=now()
 where id=v_conversation and organization_id=p_organization_id and user_id=auth.uid();
 return jsonb_build_object('conversation_id',v_conversation,'text',trim(p_answer),'status','answered');
end$$;

revoke all on function koinon_private.connect_ai_exchange(uuid,uuid,uuid,text,text,text)
 from public,anon,authenticated;
grant execute on function koinon_private.connect_ai_exchange(uuid,uuid,uuid,text,text,text)
 to authenticated;
create function public.connect_ai_exchange(
 p_organization_id uuid,p_conversation_id uuid,p_request_id uuid,
 p_message text,p_answer text,p_signature text
) returns jsonb language sql security invoker set search_path='' as $$
 select koinon_private.connect_ai_exchange(p_organization_id,p_conversation_id,p_request_id,
   p_message,p_answer,p_signature)
$$;
revoke all on function public.connect_ai_exchange(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.connect_ai_exchange(uuid,uuid,uuid,text,text,text) to authenticated;
