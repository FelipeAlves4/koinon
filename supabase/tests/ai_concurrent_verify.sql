do $$
declare v_conversation uuid;
begin
 if (select count(*) from public.connect_messages
  where external_message_id='88888888-8888-4888-8888-888888888888')<>1 then
  raise exception 'concurrent request duplicated user turn';end if;
 select conversation_id into v_conversation from public.connect_messages
  where external_message_id='88888888-8888-4888-8888-888888888888';
 if (select count(*) from public.connect_messages where conversation_id=v_conversation)<>2 then
  raise exception 'concurrent request duplicated assistant turn';end if;
end$$;
