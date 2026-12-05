set role authenticated;
set request.jwt.claim.sub='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
declare v_org uuid:='11111111-1111-4111-8111-111111111111';
 v_user text:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 v_req uuid:='88888888-8888-4888-8888-888888888888';
 v_message text:='';v_part text;v_sig text;
begin
 foreach v_part in array array[v_org::text,v_user,v_req::text,'','Quantos visitantes?','4 visitantes.'] loop
  v_message:=v_message||octet_length(convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_sig:=encode(extensions.hmac(convert_to(v_message,'UTF8'),
  convert_to('isolated-memory-secret-32-characters-minimum','UTF8'),'sha256'),'hex');
 perform public.connect_ai_exchange(v_org,null,v_req,'Quantos visitantes?','4 visitantes.',v_sig);
end$$;
