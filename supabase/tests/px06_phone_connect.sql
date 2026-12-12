-- PX 06 · bloco 2: telefone único, Connect conversacional, edição posterior e diagnóstico, sobre o seed sintético descartável.
begin;
select set_config('px.manager_a', :'manager_a', false);
select set_config('px.manager_b', :'manager_b', false);
select set_config('px.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('px.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.assert(p_ok boolean, p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'assertion failed: %', p_message; end if; end$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then raise exception 'unexpected error for %: %', p_sql, sqlerrm; end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;

-- A. Regras puras (como administrador do banco; as funções privadas não são chamáveis pelo navegador).
do $$
begin
  perform pg_temp.assert(koinon_private.is_valid_contact_phone('+5511999999999'), 'br mobile');
  perform pg_temp.assert(koinon_private.is_valid_contact_phone('+551133334444'), 'br landline');
  perform pg_temp.assert(koinon_private.is_valid_contact_phone('+351912345678'), 'foreign e164');
  perform pg_temp.assert(not koinon_private.is_valid_contact_phone('+5501999999999'), 'ddd starting with 0');
  perform pg_temp.assert(not koinon_private.is_valid_contact_phone('+55119999999'), 'short br');
  perform pg_temp.assert(not koinon_private.is_valid_contact_phone('5511999999999'), 'no plus');
  perform pg_temp.assert(not koinon_private.is_valid_contact_phone(null), 'null');

  perform pg_temp.assert(koinon_private.connect_normalize_phone('(11) 99999-9999') = '+5511999999999', 'mask');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('11999999999') = '+5511999999999', 'digits');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('011 99999-9999') = '+5511999999999', 'trunk zero');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('5511999999999') = '+5511999999999', '55 without plus');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('+55 (11) 3333-4444') = '+551133334444', 'landline');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('+351 912 345 678') = '+351912345678', 'foreign');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('99999-9999') is null, 'short');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('ligue 11999999999') is null, 'text');
  perform pg_temp.assert(koinon_private.connect_normalize_phone('+5501999999999') is null, 'bad ddd');

  perform pg_temp.assert(koinon_private.connect_parse_create_person('Cadastre Maria Silva como visitante') = '{"command":true,"name":"Maria Silva","status":"visitante"}'::jsonb, 'parse basic');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('cadastrar o visitante Maria Silva na Sede') ->> 'status' = 'visitante', 'parse noun status');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('cadastrar o visitante Maria Silva') ->> 'status' = 'visitante', 'status from noun');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('Adicione a Maria da Silva como membro na congregação Sede') = '{"command":true,"name":"Maria da Silva","status":"membro","congregation":"Sede"}'::jsonb, 'parse congregation');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('Registre João Souza como visitante da Sede com telefone (11) 98888-7777') = '{"command":true,"name":"João Souza","status":"visitante","congregation":"Sede","phone":"+5511988887777"}'::jsonb, 'parse phone');
  perform pg_temp.assert((koinon_private.connect_parse_create_person('Cadastre Ana como visitante telefone 123456789012345678') ->> 'phone_invalid')::boolean, 'parse bad phone flagged');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('Cadastre') = '{"command":true}'::jsonb, 'bare command');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('crie uma tarefa para Maria') is null, 'task is not a person');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('registre visita de Maria') is null, 'visit is not a person');
  perform pg_temp.assert(koinon_private.connect_parse_create_person('quantos visitantes vieram') is null, 'query is not a command');
end$$;

insert into public.congregations (id, organization_id, name)
values ('31111111-1111-4111-8111-111111111112', '11111111-1111-4111-8111-111111111111', 'Alfa Norte')
on conflict (id) do nothing;

grant execute on function pg_temp.become(text), pg_temp.assert(boolean, text), pg_temp.expect_error(text, text) to authenticated;

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  beta constant uuid := '22222222-2222-4222-8222-222222222222';
  centro constant uuid := '31111111-1111-4111-8111-111111111111';
  r jsonb; conv uuid; pid uuid; pid2 uuid; readiness jsonb; saved jsonb;
  function_say text;
begin
  perform pg_temp.become('manager_a');

  -- B. Cadastro pelo Connect COM telefone, tudo na mesma frase.
  r := public.connect_receive(alpha, null, 'Cadastre Teresa Nunes como visitante na Alfa Centro com telefone (11) 98888-7777', gen_random_uuid());
  conv := (r ->> 'conversation_id')::uuid;
  perform pg_temp.assert(r ->> 'status' = 'pending', 'prepared with phone: ' || r::text);
  perform pg_temp.assert(r ->> 'text' like '%terminado em 7777%' and r ->> 'text' not like '%Sem telefone%', 'confirmation shows last digits only');
  perform pg_temp.assert(r ->> 'text' not like '%98888%', 'phone is not echoed');
  r := public.connect_receive(alpha, conv, 'Confirmo', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'executed' and r ->> 'text' like '%cadastrada com sucesso.' , 'executed: ' || r::text);
  select id into pid from public.people where organization_id = alpha and name = 'Teresa Nunes';
  perform pg_temp.assert(pid is not null, 'person created');
  perform pg_temp.assert((select phone from public.people where id = pid) = '+5511988887777', 'phone persisted normalized');
  readiness := public.person_contact_readiness(alpha, pid);
  perform pg_temp.assert((readiness ->> 'hasPhone')::boolean and (readiness ->> 'phoneValid')::boolean, 'readiness phone');
  perform pg_temp.assert(readiness -> 'reasons' ->> 'acolhimento' = 'sem_consentimento', 'no consent yet: ' || readiness::text);
  perform public.set_communication_consent(pid, alpha, 'acolhimento', true);
  perform pg_temp.assert((public.person_contact_readiness(alpha, pid) -> 'reasons' ->> 'acolhimento') is null, 'eligible after phone + consent');
  perform pg_temp.assert((public.person_contact_readiness(alpha, pid) -> 'reasons' ->> 'eventos') = 'sem_consentimento', 'other purposes stay blocked');

  -- C. Cadastro pelo Connect SEM telefone: avisa, deixa continuar e a Central bloqueia.
  r := public.connect_receive(alpha, null, 'Cadastre Paulo Souza como membro na Alfa Centro', gen_random_uuid());
  conv := (r ->> 'conversation_id')::uuid;
  perform pg_temp.assert(r ->> 'status' = 'awaiting_phone' and r -> 'options' @> '["Sem telefone"]'::jsonb, 'asks phone: ' || r::text);
  r := public.connect_receive(alpha, conv, '123', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'awaiting_phone' and r ->> 'text' like '%não parece válido%', 'invalid phone answer re-asks');
  r := public.connect_receive(alpha, conv, 'sem telefone', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'pending' and r ->> 'text' like '%Sem telefone%', 'pending with warning: ' || r::text);
  r := public.connect_receive(alpha, conv, 'Confirmo', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'executed' and r ->> 'text' like '%Atenção: sem telefone%', 'executed with warning');
  select id into pid2 from public.people where organization_id = alpha and name = 'Paulo Souza';
  perform pg_temp.assert((select phone from public.people where id = pid2) is null, 'no phone stored');
  perform public.set_communication_consent(pid2, alpha, 'acolhimento', true);
  perform public.set_communication_consent(pid2, alpha, 'eventos', true);
  perform public.set_communication_consent(pid2, alpha, 'comunicados', true);
  readiness := public.person_contact_readiness(alpha, pid2);
  perform pg_temp.assert(not (readiness ->> 'hasPhone')::boolean, 'readiness: no phone');
  perform pg_temp.assert(readiness -> 'reasons' ->> 'acolhimento' = 'telefone_invalido'
    and readiness -> 'reasons' ->> 'eventos' = 'telefone_invalido' and readiness -> 'reasons' ->> 'comunicados' = 'telefone_invalido',
    'consent alone does not make a person eligible: ' || readiness::text);

  -- D. Edição posterior do telefone persiste e libera a elegibilidade (consentimentos já registrados).
  saved := public.save_person_checked(pid2, alpha, 'Paulo Souza', 'membro', centro, '+5511977776666', null, false);
  perform pg_temp.assert(saved ->> 'kind' = 'saved' and (saved ->> 'id')::uuid = pid2, 'update saved');
  perform pg_temp.assert((select phone from public.people where id = pid2) = '+5511977776666', 'edited phone persisted');
  readiness := public.person_contact_readiness(alpha, pid2);
  perform pg_temp.assert(readiness -> 'reasons' ->> 'acolhimento' is null and readiness -> 'reasons' ->> 'eventos' is null
    and readiness -> 'reasons' ->> 'comunicados' is null, 'eligible after later edit: ' || readiness::text);
  -- Apagar o telefone volta a bloquear.
  perform public.save_person_checked(pid2, alpha, 'Paulo Souza', 'membro', centro, null, null, false);
  perform pg_temp.assert((public.person_contact_readiness(alpha, pid2) -> 'reasons' ->> 'acolhimento') = 'telefone_invalido', 'cleared phone blocks again');

  -- E. Regra única também no cadastro: BR inválido recusado, estrangeiro válido aceito, vazio permitido.
  perform pg_temp.expect_error(format('select public.save_person_checked(%L, %L, ''Paulo Souza'', ''membro'', %L, ''+5501999999999'', null, false)', pid2, alpha, centro), 'invalid phone');
  perform pg_temp.expect_error(format('select public.save_person_checked(%L, %L, ''Paulo Souza'', ''membro'', %L, ''+55119999999'', null, false)', pid2, alpha, centro), 'invalid phone');
  perform public.save_person_checked(pid2, alpha, 'Paulo Souza', 'membro', centro, '+351912345678', null, false);
  perform pg_temp.assert((select phone from public.people where id = pid2) = '+351912345678', 'foreign accepted');

  -- F. Etapas: congregação por opções; telefone digitado na frase com formato inválido é sinalizado.
  r := public.connect_receive(alpha, null, 'Cadastre Ana Lima como visitante', gen_random_uuid());
  conv := (r ->> 'conversation_id')::uuid;
  perform pg_temp.assert(r ->> 'status' = 'awaiting_congregation' and r -> 'options' @> '["Alfa Centro","Alfa Norte"]'::jsonb, 'congregation options: ' || r::text);
  r := public.connect_receive(alpha, conv, 'Alfa Norte', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'awaiting_phone', 'then asks phone: ' || r::text);
  r := public.connect_receive(alpha, conv, '+55 11 96666-5555', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'pending' and r ->> 'text' like '%Alfa Norte%terminado em 5555%', 'pending names the congregation, not an id: ' || r::text);
  perform pg_temp.assert(r ->> 'text' !~ '[0-9a-f]{8}-[0-9a-f]{4}', 'no uuid in the reply');
  r := public.connect_receive(alpha, conv, 'Cancelar', gen_random_uuid());
  perform pg_temp.assert(not exists (select 1 from public.people where organization_id = alpha and name = 'Ana Lima'), 'cancel creates nothing');
  perform pg_temp.assert(
    (public.connect_history(alpha, conv) -> 'messages' -> 1 -> 'options') @> '["Alfa Centro","Alfa Norte"]'::jsonb, 'history keeps options');

  -- F2. Sem “como visitante”, a congregação existente é reconhecida no fim da frase.
  r := public.connect_receive(alpha, null, 'Cadastrar o visitante Carlos Dias na Alfa Norte', gen_random_uuid());
  conv := (r ->> 'conversation_id')::uuid;
  perform pg_temp.assert(r ->> 'status' = 'awaiting_phone' and r ->> 'text' like '%Carlos Dias%', 'noun form with congregation: ' || r::text);
  r := public.connect_receive(alpha, conv, 'sem telefone', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'pending' and r ->> 'text' like '%Alfa Norte%', 'congregation resolved from the sentence: ' || r::text);
  perform public.connect_receive(alpha, conv, 'Cancelar', gen_random_uuid());

  -- G. Pergunta de nome e situação; conversa não confunde com tarefa.
  r := public.connect_receive(alpha, null, 'Cadastre', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'awaiting_name', 'asks name');
  conv := (r ->> 'conversation_id')::uuid;
  r := public.connect_receive(alpha, conv, 'Lucas Prado', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'awaiting_status' and r -> 'options' @> '["Visitante","Membro"]'::jsonb, 'asks status');
  r := public.connect_receive(alpha, conv, 'Visitante', gen_random_uuid());
  perform pg_temp.assert(r ->> 'status' = 'awaiting_congregation', 'asks congregation');
  r := public.connect_receive(alpha, null, 'crie uma tarefa para Maria', gen_random_uuid());
  perform pg_temp.assert(r ->> 'text' like 'Posso cadastrar pessoas%', 'help for unsupported request');

  -- H. Arquivar conversa: some da lista, mensagens permanecem, nada pendente sobra.
  conv := (r ->> 'conversation_id')::uuid;
  perform pg_temp.assert(public.connect_archive_conversation(alpha, conv), 'archived');
  perform pg_temp.assert(not exists (select 1 from jsonb_array_elements(public.connect_history(alpha, null) -> 'conversations') c where (c ->> 'id')::uuid = conv), 'not listed anymore');
  perform pg_temp.expect_error(format('select public.connect_history(%L, %L)', alpha, conv), 'active own conversation required');
  perform pg_temp.expect_error(format('select public.connect_receive(%L, %L, ''oi'', gen_random_uuid())', alpha, conv), 'active own conversation required');
  perform pg_temp.expect_error(format('select public.connect_archive_conversation(%L, %L)', alpha, conv), 'active own conversation required');

  -- I. Isolamento e papéis.
  perform pg_temp.become('manager_b');
  perform pg_temp.expect_error(format('select public.person_contact_readiness(%L, %L)', alpha, pid), '');
  perform pg_temp.expect_error(format('select public.connect_receive(%L, null, ''Cadastre X como visitante'', gen_random_uuid())', alpha), '');
  perform pg_temp.become('collaborator');
  perform pg_temp.expect_error(format('select public.person_contact_readiness(%L, %L)', alpha, pid), '');
  perform pg_temp.expect_error(format('select public.connect_receive(%L, null, ''Cadastre X como visitante'', gen_random_uuid())', alpha), '');
  perform pg_temp.become('manager_a');
  -- Pessoa de outra organização não é lida por quem gerencia só a Alfa... (manager_a gerencia as duas; a pessoa de Beta é outro tenant)
  perform pg_temp.expect_error(format('select public.person_contact_readiness(%L, %L)', beta, pid), '');
end$$;
rollback;
