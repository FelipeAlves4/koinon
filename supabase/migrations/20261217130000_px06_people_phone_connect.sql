-- PX 06 · bloco 2: telefone consistente (Pessoas, Connect, Forms), Connect conversacional e diagnóstico de contato.
-- Nenhuma regra de elegibilidade muda: `koinon_whatsapp.ineligibility` continua sendo a única regra. Esta migration só
-- (1) dá ao cadastro a MESMA regra de telefone, (2) deixa o Connect coletar o telefone (opcional) e conversar melhor,
-- (3) expõe, a gestores, o motivo de inelegibilidade devolvido pela própria regra, (4) permite arquivar conversas.
-- As funções existentes são ajustadas a partir da definição instalada (como a AUTH-01B.1), preservando a identidade canônica.

-- 1. Regra única de telefone de contato: E.164 e, para +55, DDD (1-9)(0-9) + 8 ou 9 dígitos (igual a koinon_whatsapp.ineligibility).
create function koinon_private.is_valid_contact_phone(p_phone text) returns boolean
language sql immutable set search_path = '' as $$
  select p_phone is not null and p_phone ~ '^[+][1-9][0-9]{7,14}$'
     and (p_phone not like '+55%' or p_phone ~ '^[+]55[1-9][0-9][0-9]{8,9}$')
$$;

-- Normaliza o que a pessoa digitou (mesma regra de src/lib/phone.ts); null quando inutilizável.
create function koinon_private.connect_normalize_phone(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare t text := trim(coalesce(p_text, '')); digits text; national text; intl text;
begin
  if t = '' or t !~ '^[+]?[0-9[:space:]().-]+$' then return null; end if;
  digits := regexp_replace(t, '[^0-9]', '', 'g');
  if left(t, 1) = '+' then
    intl := digits;
  else
    national := regexp_replace(digits, '^0([1-9])', '\1');
    if national ~ '^55[1-9][0-9][0-9]{8,9}$' then intl := national;
    elsif char_length(national) in (10, 11) then intl := '55' || national;
    else return null; end if;
  end if;
  if intl !~ '^[1-9][0-9]{7,14}$' then return null; end if;
  if intl like '55%' and intl !~ '^55[1-9][0-9][0-9]{8,9}$' then return null; end if;
  return '+' || intl;
end$$;

-- 2. Interpretação determinística de "cadastrar pessoa" (sem efeitos colaterais; só devolve candidatos).
create function koinon_private.connect_parse_create_person(p_message text) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  t text := regexp_replace(trim(coalesce(p_message, '')), '[[:space:]]+', ' ', 'g');
  m text[]; ph text; v_name text; v_status text; v_cong text; v_phone text; v_bad boolean := false; rest text;
begin
  m := regexp_match(t, '^(?:cadastr(?:e|ar|a)|registr(?:e|ar|a)|adicion(?:e|ar|a)|inclu(?:a|ir)|cri(?:e|ar)) (.+)$', 'i');
  if m is null then
    if t ~* '^(?:cadastr(?:e|ar|a)|registr(?:e|ar|a)|adicion(?:e|ar|a)|inclu(?:a|ir)|cri(?:e|ar))$' then
      return jsonb_build_object('command', true);
    end if;
    return null;
  end if;
  t := m[1];
  -- Outros pedidos que começam com o mesmo verbo não são cadastro de pessoa.
  if t ~* '^(?:(?:a|o|uma?|nov[ao]) )?(?:tarefa|jornada|visita|acompanhamento|evento|mensagem|lembrete|congrega[çc][ãa]o|automa[çc][ãa]o|culto)\M' then return null; end if;
  ph := (regexp_match(t, '(\(?\+?[0-9][0-9()[:space:].-]{6,}[0-9])'))[1];
  if ph is not null then
    t := trim(replace(t, ph, ' '));
    t := trim(regexp_replace(t, ' ?[,;]? ?(?:com )?(?:o |a |um |uma )?(?:telefone|whatsapp|celular|fone|n[uú]mero)(?: (?:é|e|de))? ?:?', ' ', 'gi'));
    v_phone := koinon_private.connect_normalize_phone(ph);
    v_bad := v_phone is null;
  end if;
  t := trim(regexp_replace(t, '[[:space:]]+', ' ', 'g'));
  m := regexp_match(t, '^(.*?) como (visitante|membro)(?: (.*))?$', 'i');
  if m is not null then
    v_name := trim(m[1]); v_status := lower(m[2]); rest := nullif(trim(coalesce(m[3], '')), '');
    if rest is not null then
      m := regexp_match(rest, '^(?:da|do|na|no|em)(?: congrega[çc][ãa]o)? (.+)$', 'i');
      v_cong := trim(regexp_replace(coalesce(m[1], rest), '[.!?,;]+$', ''));
    end if;
  else
    m := regexp_match(t, '^(?:(?:a|o|uma?|nov[ao]) )?(visitante|membro) (.+)$', 'i');
    if m is not null then
      v_status := lower(m[1]); v_name := trim(m[2]);
    else
      m := regexp_match(t, '^(?:(?:a|o|uma?|nov[ao]) )?pessoa (.+)$', 'i');
      v_name := trim(coalesce(m[1], t));
    end if;
  end if;
  v_name := trim(regexp_replace(trim(regexp_replace(coalesce(v_name, ''), '[.!?,;]+$', '')), '^(?:(?:a|o|um|uma|nov[ao]) )*(?:pessoa )?', '', 'i'));
  if char_length(v_name) < 2 or char_length(v_name) > 160 or v_name ~ '[0-9<>]' or v_name ~* '(https?:|www[.])' then v_name := null; end if;
  return jsonb_strip_nulls(jsonb_build_object('command', true, 'name', v_name, 'status', v_status,
    'congregation', nullif(v_cong, ''), 'phone', v_phone, 'phone_invalid', case when v_bad then true end));
end$$;

create function koinon_private.connect_congregation_options(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(name order by name), '[]'::jsonb)
  from (select g.name from public.congregations g where g.organization_id = p_organization_id and g.active
        order by g.name limit 12) t
$$;

-- Resposta com opções selecionáveis (a UI só reenvia o texto da opção como mensagem; nada de novo é autorizado por ela).
create function koinon_private.connect_reply_ex(p_organization_id uuid, p_conversation_id uuid, p_request_id uuid, p_text text,
  p_context jsonb, p_pending_id uuid, p_status text, p_options jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.connect_conversations set context = coalesce(p_context, '{}'::jsonb), last_message_at = now()
  where id = p_conversation_id and organization_id = p_organization_id and user_id = koinon_private.current_identity_id();
  perform koinon_private.connect_insert_message(p_organization_id, p_conversation_id, 'assistant', p_text, null,
    jsonb_strip_nulls(jsonb_build_object('in_reply_to', p_request_id::text, 'status', p_status,
      'pending_action_id', p_pending_id, 'options', case when jsonb_typeof(p_options) = 'array' and jsonb_array_length(p_options) > 0 then p_options end)));
  return jsonb_strip_nulls(jsonb_build_object('conversation_id', p_conversation_id, 'text', p_text,
    'pending_action_id', p_pending_id, 'status', p_status,
    'options', case when jsonb_typeof(p_options) = 'array' and jsonb_array_length(p_options) > 0 then p_options end));
end$$;

-- 3. Ajustes sobre as definições instaladas.
do $migration$
declare def text; pos integer; mid_end integer; head text; mid text; tail text;
  fixed_head text; new_def text;
  sig text;
  function_end constant text := 'end$function$';
begin
  -- 3.1 validate_person usa a regra única de telefone.
  sig := 'koinon_private.validate_person(text,text,text,text,uuid,uuid)';
  def := pg_get_functiondef(sig::regprocedure);
  if position($q$if p_phone is not null and (p_phone !~ '^[+][1-9][0-9]{7,14}$') then raise exception 'invalid phone'; end if;$q$ in def) = 0 then
    raise exception 'unexpected validate_person definition'; end if;
  def := replace(def, $q$if p_phone is not null and (p_phone !~ '^[+][1-9][0-9]{7,14}$') then raise exception 'invalid phone'; end if;$q$,
                      $q$if p_phone is not null and not koinon_private.is_valid_contact_phone(p_phone) then raise exception 'invalid phone'; end if;$q$);
  execute def;

  -- 3.2 connect_prepare: telefone opcional no create_person.
  sig := 'koinon_private.connect_prepare(uuid,uuid,text,jsonb,uuid)';
  def := pg_get_functiondef(sig::regprocedure);
  if position($q$when 'create_person' then v_required:=array['name','status','congregation_id']; v_allowed:=v_required;$q$ in def) = 0
     or position($q$validate_person(p_payload->>'name',p_payload->>'status',null,null,(p_payload->>'congregation_id')::uuid,p_organization_id)$q$ in def) = 0 then
    raise exception 'unexpected connect_prepare definition'; end if;
  def := replace(def, $q$when 'create_person' then v_required:=array['name','status','congregation_id']; v_allowed:=v_required;$q$,
                      $q$when 'create_person' then v_required:=array['name','status','congregation_id']; v_allowed:=v_required||array['phone'];$q$);
  def := replace(def, $q$validate_person(p_payload->>'name',p_payload->>'status',null,null,(p_payload->>'congregation_id')::uuid,p_organization_id)$q$,
                      $q$validate_person(p_payload->>'name',p_payload->>'status',p_payload->>'phone',null,(p_payload->>'congregation_id')::uuid,p_organization_id)$q$);
  execute def;

  -- 3.3 connect_resolve: grava o telefone confirmado.
  sig := 'koinon_private.connect_resolve(uuid,uuid,uuid,boolean)';
  def := pg_get_functiondef(sig::regprocedure);
  if position($q$(a.payload->>'congregation_id')::uuid,null,null,null)$q$ in def) = 0 then raise exception 'unexpected connect_resolve definition'; end if;
  def := replace(def, $q$(a.payload->>'congregation_id')::uuid,null,null,null)$q$, $q$(a.payload->>'congregation_id')::uuid,a.payload->>'phone',null,null)$q$);
  execute def;

  -- 3.4 connect_history: opções da última resposta e nome da congregação no pedido pendente.
  sig := 'koinon_private.connect_history(uuid,uuid)';
  def := pg_get_functiondef(sig::regprocedure);
  if position($q$jsonb_build_object('id',id,'role',role,'content',content,'created_at',created_at)$q$ in def) = 0
     or position($q$'payload',payload,$q$ in def) = 0 then raise exception 'unexpected connect_history definition'; end if;
  def := replace(def, $q$jsonb_build_object('id',id,'role',role,'content',content,'created_at',created_at)$q$,
                      $q$jsonb_strip_nulls(jsonb_build_object('id',id,'role',role,'content',content,'created_at',created_at,'options',metadata->'options'))$q$);
  def := replace(def, $q$'payload',payload,$q$,
                      $q$'payload',payload||jsonb_build_object('congregation_name',coalesce((select g.name from public.congregations g where g.organization_id=p_organization_id and g.id::text=payload->>'congregation_id'),'')),$q$);
  execute def;

  -- 3.5 connect_receive: conversa por etapas (nome, situação, congregação, telefone opcional) e variações naturais.
  sig := 'koinon_private.connect_receive(uuid,uuid,text,uuid)';
  def := pg_get_functiondef(sig::regprocedure);
  pos := position($q$if lower(p_message) like '%quantos visitantes%' then$q$ in def);
  mid_end := position($q$if v_context ? 'name' and v_context ? 'status' and not(v_context ? 'congregation_id') then$q$ in def);
  if pos = 0 or mid_end = 0 or mid_end < pos or position('declare v_conversation uuid;' in def) = 0
     or position($q$'pending_action_id',m.metadata->>'pending_action_id')$q$ in def) = 0
     or position($q$format('%s foi cadastrada com sucesso.',v_pending.payload->>'name')$q$ in def) = 0 then
    raise exception 'unexpected connect_receive definition'; end if;
  head := substr(def, 1, pos - 1);
  mid := substr(def, pos, mid_end - pos);
  head := replace(head, 'declare v_conversation uuid;', 'declare v_phone text; v_parsed jsonb; v_cong text; v_opts jsonb; v_conversation uuid;');
  head := replace(head, $q$'pending_action_id',m.metadata->>'pending_action_id')$q$,
                        $q$'pending_action_id',m.metadata->>'pending_action_id','options',m.metadata->'options')$q$);
  head := replace(head, $q$format('%s foi cadastrada com sucesso.',v_pending.payload->>'name')$q$,
    $q$format('%s foi cadastrada com sucesso.%s',v_pending.payload->>'name',case when v_pending.payload ? 'phone' then '' else ' Atenção: sem telefone, esta pessoa não poderá receber mensagens até que o telefone seja informado na ficha dela.' end)$q$);
  tail := $tail$
 v_parsed:=koinon_private.connect_parse_create_person(p_message);
 if v_parsed is not null then
  -- Novo comando: recomeça o cadastro com o que já veio na frase.
  v_context:=jsonb_build_object('idempotency_key',gen_random_uuid())||(v_parsed-'command'-'congregation'-'phone_invalid');
  v_cong:=v_parsed->>'congregation';
  -- Sem “como visitante/membro” a congregação só é separada do nome se existir uma congregação ativa com esse nome.
  if v_cong is null and v_context ? 'name' then
   v_match:=regexp_match(v_context->>'name','^(.+) (?:na|no|em|da|do) (?:congrega[çc][ãa]o )?(.+)$','i');
   if v_match is not null and exists(select 1 from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(trim(v_match[2]))) then
    v_context:=v_context||jsonb_build_object('name',trim(v_match[1]));
    v_cong:=trim(v_match[2]);
   end if;
  end if;
  if (v_parsed->>'phone_invalid')::boolean is true then v_context:=v_context||jsonb_build_object('awaiting','phone','phone_bad',true); end if;
 elsif v_context ? 'awaiting' then
  v_cong:=null;
  case v_context->>'awaiting'
   when 'name' then
    v_text:=trim(regexp_replace(trim(p_message),'[.!?,;]+$',''));
    if char_length(v_text) not between 2 and 160 or v_text ~ '[0-9<>]' then
     return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,'Não entendi o nome. Digite o nome completo da pessoa.',v_context,null,'awaiting_name',null);
    end if;
    v_context:=(v_context-'awaiting')||jsonb_build_object('name',v_text);
   when 'status' then
    if lower(trim(p_message)) ~ '^(visitante|membro)[.!?]*$' then v_context:=(v_context-'awaiting')||jsonb_build_object('status',lower(regexp_replace(trim(p_message),'[.!?]+$',''))); 
    else return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,'Responda “visitante” ou “membro”.',v_context,null,'awaiting_status','["Visitante","Membro"]'::jsonb); end if;
   when 'congregation' then
    v_cong:=trim(regexp_replace(regexp_replace(trim(p_message),'^(na|no|da|do|em)[[:space:]]+(congrega[çc][ãa]o[[:space:]]+)?','','i'),'[.!?]+$','','g'));
    v_context:=v_context-'awaiting';
   when 'phone' then
    if lower(trim(p_message)) ~ '^(sem telefone|sem|nao tenho|não tenho|pular|continuar|continuar sem telefone|nenhum)[.!?]*$' then
     v_context:=(v_context-'awaiting'-'phone_bad')||jsonb_build_object('phone_skipped',true);
    else
     v_phone:=koinon_private.connect_normalize_phone(p_message);
     if v_phone is null then
      return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,'Esse telefone não parece válido. Envie com DDD, por exemplo (11) 99999-9999, ou responda “sem telefone”.',v_context,null,'awaiting_phone','["Sem telefone"]'::jsonb);
     end if;
     v_context:=(v_context-'awaiting'-'phone_bad')||jsonb_build_object('phone',v_phone);
    end if;
   else v_context:=v_context-'awaiting';
  end case;
 else
  return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Posso cadastrar pessoas, consultar quantos visitantes chegaram no mês e quantas tarefas estão atrasadas. Exemplo: “Cadastre Maria Silva como visitante”.',v_context,null,'active');
 end if;
 -- Etapas: nome, situação, congregação, telefone (opcional) e confirmação.
 if not (v_context ? 'name') then
  return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,'Qual é o nome da pessoa?',v_context||jsonb_build_object('awaiting','name'),null,'awaiting_name',null);
 end if;
 if not (v_context ? 'status') then
  return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,format('%s é visitante ou membro?',v_context->>'name'),v_context||jsonb_build_object('awaiting','status'),null,'awaiting_status','["Visitante","Membro"]'::jsonb);
 end if;
 if not (v_context ? 'congregation_id') then
  if v_cong is null then
   select count(*) into v_count from public.congregations where organization_id=p_organization_id and active;
   if v_count=1 then
    select id,name into v_congregation_id,v_congregation_name from public.congregations where organization_id=p_organization_id and active;
    v_context:=v_context||jsonb_build_object('congregation_id',v_congregation_id,'congregation_name',v_congregation_name);
   end if;
  else
   select count(*) into v_count from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(v_cong);
   if v_count=1 then
    select id,name into v_congregation_id,v_congregation_name from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(v_cong);
    v_context:=v_context||jsonb_build_object('congregation_id',v_congregation_id,'congregation_name',v_congregation_name);
   end if;
  end if;
  if not (v_context ? 'congregation_id') then
   v_opts:=koinon_private.connect_congregation_options(p_organization_id);
   if jsonb_array_length(v_opts)=0 then
    return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Não há congregação ativa nesta igreja. Peça à administração para cadastrar uma.',jsonb_build_object('idempotency_key',v_context->'idempotency_key'),null,'active');
   end if;
   return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,
    case when v_cong is null then format('Em qual congregação %s será cadastrado(a)? Escolha uma opção.',v_context->>'name') else 'Não encontrei essa congregação. Escolha uma das opções ou digite o nome exato.' end,
    v_context||jsonb_build_object('awaiting','congregation'),null,'awaiting_congregation',v_opts);
  end if;
 end if;
 if not (v_context ? 'phone') and not (v_context ? 'phone_skipped') then
  return koinon_private.connect_reply_ex(p_organization_id,v_conversation,p_request_id,
   case when (v_context->>'phone_bad')::boolean is true then 'O telefone informado não parece válido. Envie com DDD, por exemplo (11) 99999-9999, ou continue sem telefone.'
        else format('Quer informar o telefone de %s? É opcional: envie com DDD ou responda “sem telefone”.',v_context->>'name') end,
   v_context||jsonb_build_object('awaiting','phone'),null,'awaiting_phone','["Sem telefone"]'::jsonb);
 end if;
 v_context:=v_context-'awaiting'-'phone_bad';
 v_action:=koinon_private.connect_prepare(p_organization_id,v_conversation,'create_person',
  jsonb_strip_nulls(jsonb_build_object('name',v_context->>'name','status',v_context->>'status','congregation_id',v_context->>'congregation_id','phone',v_context->>'phone')),(v_context->>'idempotency_key')::uuid);
 v_context:=v_context||jsonb_build_object('pending_action_id',v_action);
 return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,
  format('Confirma o cadastro de %s como %s da congregação %s%s?%s',v_context->>'name',v_context->>'status',v_context->>'congregation_name',
   case when v_context ? 'phone' then ', telefone terminado em '||right(v_context->>'phone',4) else '' end,
   case when v_context ? 'phone' then '' else ' Sem telefone: esta pessoa não receberá mensagens até que o telefone seja informado.' end),
  v_context,v_action,'pending');
$tail$;
  new_def := head || mid || tail || function_end || E'\n';
  execute new_def;
end
$migration$;

-- 4. Diagnóstico de contato (gestor): o motivo vem da própria regra única; o número nunca é devolvido.
create function koinon_private.person_contact_readiness(p_organization_id uuid, p_person_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_phone text; v_purpose text; v_out jsonb := '{}'::jsonb;
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  select p.phone into v_phone from public.people p where p.id = p_person_id and p.organization_id = p_organization_id;
  if not found then raise exception 'person not found'; end if;
  foreach v_purpose in array array['acolhimento', 'eventos', 'comunicados'] loop
    v_out := v_out || jsonb_build_object(v_purpose,
      koinon_whatsapp.ineligibility(p_organization_id, p_person_id, v_purpose, 'canal'));
  end loop;
  return jsonb_build_object('hasPhone', v_phone is not null, 'phoneValid', koinon_private.is_valid_contact_phone(v_phone), 'reasons', v_out);
end$$;
revoke all on function koinon_private.person_contact_readiness(uuid, uuid) from public, anon;
grant execute on function koinon_private.person_contact_readiness(uuid, uuid) to authenticated;
create function public.person_contact_readiness(p_organization_id uuid, p_person_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$select koinon_private.person_contact_readiness(p_organization_id, p_person_id)$$;
revoke all on function public.person_contact_readiness(uuid, uuid) from public, anon;
grant execute on function public.person_contact_readiness(uuid, uuid) to authenticated;

-- 5. Arquivar conversa do Connect (não apaga: mensagens e ações continuam para auditoria/retenção).
create function koinon_private.connect_archive_conversation(p_organization_id uuid, p_conversation_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  update public.connect_pending_actions set status = 'cancelled'
  where organization_id = p_organization_id and conversation_id = p_conversation_id and status = 'pending'
    and user_id = koinon_private.current_identity_id();
  update public.connect_conversations set status = 'closed'
  where id = p_conversation_id and organization_id = p_organization_id
    and user_id = koinon_private.current_identity_id() and status = 'active';
  if not found then raise exception 'active own conversation required'; end if;
  return true;
end$$;
revoke all on function koinon_private.connect_archive_conversation(uuid, uuid) from public, anon;
grant execute on function koinon_private.connect_archive_conversation(uuid, uuid) to authenticated;
create function public.connect_archive_conversation(p_organization_id uuid, p_conversation_id uuid) returns boolean
language sql security invoker set search_path = '' as $$select koinon_private.connect_archive_conversation(p_organization_id, p_conversation_id)$$;
revoke all on function public.connect_archive_conversation(uuid, uuid) from public, anon;
grant execute on function public.connect_archive_conversation(uuid, uuid) to authenticated;

revoke all on function koinon_private.connect_reply_ex(uuid, uuid, uuid, text, jsonb, uuid, text, jsonb),
  koinon_private.connect_parse_create_person(text), koinon_private.connect_normalize_phone(text),
  koinon_private.connect_congregation_options(uuid) from public, anon, authenticated;
revoke all on function koinon_private.is_valid_contact_phone(text) from public, anon;
grant execute on function koinon_private.is_valid_contact_phone(text) to authenticated;
