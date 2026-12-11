-- LEGAL 01 · aceite versionado dos documentos legais e pedidos de titulares (LGPD art. 18).
-- Aditiva. Nenhum conteúdo jurídico é publicado aqui: sem linha em legal_document_versions nada é exigido.
-- Uma versão só passa a valer quando um operador a insere (migration própria, depois da aprovação jurídica).
-- Sem IP, fingerprint ou user-agent: o aceite guarda apenas quem, o quê (documento, versão, hash), quando (servidor) e o contexto.

-- ---------------------------------------------------------------------------------------------
-- 1. Registro de versões publicadas (imutável, sem grant de escrita para clientes)
-- ---------------------------------------------------------------------------------------------
create table public.legal_document_versions (
  document text not null check (document in ('terms', 'privacy', 'cookies', 'data_deletion')),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  effective_at timestamptz not null,
  -- Mudança material: exige novo aceite. Mudança editorial/visual: false, ninguém repete o aceite.
  material boolean not null default true,
  -- Documentos sem aceite (cookies, exclusão de dados) ficam nulos: só informam.
  acceptance_kind text check (acceptance_kind in ('terms_acceptance', 'privacy_acknowledgement')),
  published_at timestamptz not null default now(),
  primary key (document, version),
  unique (document, content_hash),
  check (
    (document = 'terms' and acceptance_kind is not distinct from 'terms_acceptance')
    or (document = 'privacy' and acceptance_kind is not distinct from 'privacy_acknowledgement')
    or (document in ('cookies', 'data_deletion') and acceptance_kind is null)
  )
);
alter table public.legal_document_versions enable row level security;
create policy legal_versions_read on public.legal_document_versions for select to authenticated using (true);
revoke all on public.legal_document_versions from public, anon, authenticated;
grant select on public.legal_document_versions to authenticated;

create function koinon_private.legal_immutable() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'legal records are immutable';
end$$;
create trigger legal_versions_immutable before update or delete on public.legal_document_versions
  for each row execute function koinon_private.legal_immutable();

-- ---------------------------------------------------------------------------------------------
-- 2. Aceites e ciências
-- ---------------------------------------------------------------------------------------------
create table public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  -- Identidade canônica (koinon_private.identities), nunca auth.users. Se a identidade for removida, a evidência
  -- (documento, versão, hash, hora) permanece sem o vínculo pessoal.
  user_id uuid references koinon_private.identities (id) on delete set null,
  document text not null,
  version text not null,
  content_hash text not null,
  kind text not null check (kind in ('terms_acceptance', 'privacy_acknowledgement')),
  context text not null check (context in ('first_access', 'reacceptance')),
  accepted_at timestamptz not null default now(),
  foreign key (document, version) references public.legal_document_versions (document, version),
  unique (user_id, document, version, kind)
);
create index legal_acceptances_user_idx on public.legal_acceptances (user_id, document);
alter table public.legal_acceptances enable row level security;
create policy legal_acceptances_read_own on public.legal_acceptances for select to authenticated
  using (user_id = koinon_private.current_identity_id());
revoke all on public.legal_acceptances from public, anon, authenticated;
grant select on public.legal_acceptances to authenticated;

-- Só o vínculo pessoal pode mudar (ação ON DELETE SET NULL); o resto é evidência.
create function koinon_private.legal_acceptance_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'legal records are immutable'; end if;
  if new.user_id is not null
     or (new.id, new.document, new.version, new.content_hash, new.kind, new.context, new.accepted_at)
        is distinct from (old.id, old.document, old.version, old.content_hash, old.kind, old.context, old.accepted_at) then
    raise exception 'legal records are immutable';
  end if;
  return new;
end$$;
create trigger legal_acceptances_guard before update or delete on public.legal_acceptances
  for each row execute function koinon_private.legal_acceptance_guard();

-- ---------------------------------------------------------------------------------------------
-- 3. O que ainda falta aceitar (versão vigente mais recente; só mudança material reabre)
-- ---------------------------------------------------------------------------------------------
create function public.legal_pending_documents()
returns table (document text, version text, content_hash text, acceptance_kind text)
language sql stable security definer set search_path = '' as $$
  with me as (select koinon_private.current_identity_id() as id),
  latest as (
    select distinct on (v.document) v.document, v.version, v.content_hash, v.acceptance_kind
      from public.legal_document_versions v
     where v.acceptance_kind is not null and v.effective_at <= now()
     order by v.document, v.effective_at desc),
  baseline as (
    select distinct on (v.document) v.document, v.effective_at
      from public.legal_document_versions v
     where v.acceptance_kind is not null and v.material and v.effective_at <= now()
     order by v.document, v.effective_at desc)
  select l.document, l.version, l.content_hash, l.acceptance_kind
    from latest l
    join baseline b on b.document = l.document
    cross join me
   where me.id is not null
     and not exists (
       select 1 from public.legal_acceptances a
         join public.legal_document_versions av on av.document = a.document and av.version = a.version
        where a.user_id = me.id and a.document = l.document and a.kind = l.acceptance_kind
          and av.effective_at >= b.effective_at);
$$;
revoke all on function public.legal_pending_documents() from public, anon, service_role;
grant execute on function public.legal_pending_documents() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Registrar o aceite: a identidade vem da sessão, nunca de um parâmetro
-- ---------------------------------------------------------------------------------------------
create function public.accept_legal_document(p_document text, p_version text, p_content_hash text, p_context text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := koinon_private.current_identity_id();
  v_row public.legal_document_versions%rowtype;
  v_latest text;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if p_context not in ('first_access', 'reacceptance') then raise exception 'invalid context'; end if;
  select * into v_row from public.legal_document_versions where document = p_document and version = p_version;
  if not found or v_row.acceptance_kind is null or v_row.effective_at > now() then raise exception 'document version not available'; end if;
  -- O servidor recusa um hash diferente do publicado: o texto aceito é exatamente o registrado.
  if v_row.content_hash <> p_content_hash then raise exception 'content hash mismatch'; end if;
  select v.version into v_latest from public.legal_document_versions v
   where v.document = p_document and v.acceptance_kind is not null and v.effective_at <= now()
   order by v.effective_at desc limit 1;
  if v_latest <> p_version then raise exception 'document version superseded'; end if;
  insert into public.legal_acceptances (user_id, document, version, content_hash, kind, context)
  values (v_user, p_document, p_version, v_row.content_hash, v_row.acceptance_kind, p_context)
  on conflict (user_id, document, version, kind) do nothing;
end$$;
revoke all on function public.accept_legal_document(text, text, text, text) from public, anon, service_role;
grant execute on function public.accept_legal_document(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Pedidos de titulares (LGPD art. 18). Nada é apagado por aqui: o pedido só abre o atendimento.
-- ---------------------------------------------------------------------------------------------
create table public.data_subject_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references koinon_private.identities (id) on delete set null,
  organization_id uuid references public.organizations (id),
  request_type text not null check (request_type in (
    'confirmation', 'access', 'correction', 'portability', 'consent_revocation',
    'anonymization', 'blocking', 'deletion', 'sharing_information', 'automated_decision_review')),
  -- Conta de usuário, vínculo com uma igreja e registros mantidos pela igreja são pedidos diferentes.
  scope text not null check (scope in ('account', 'church_link', 'organization_records')),
  status text not null default 'received' check (status in (
    'received', 'identity_verification', 'in_review', 'awaiting_controller', 'completed', 'denied', 'cancelled')),
  details text check (details is null or char_length(details) <= 1000),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((scope = 'account') = (organization_id is null)),
  check ((status in ('completed', 'denied', 'cancelled')) = (resolved_at is not null))
);
create index data_subject_requests_requester_idx on public.data_subject_requests (requester_id, created_at desc);
create unique index data_subject_requests_one_open on public.data_subject_requests
  (requester_id, request_type, scope, coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status not in ('completed', 'denied', 'cancelled');
alter table public.data_subject_requests enable row level security;
create policy dsr_read_own on public.data_subject_requests for select to authenticated
  using (requester_id = koinon_private.current_identity_id());
create policy dsr_read_platform on public.data_subject_requests for select to authenticated
  using (koinon_private.is_platform_administrator());
revoke all on public.data_subject_requests from public, anon, authenticated;
grant select on public.data_subject_requests to authenticated;

create table public.data_subject_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.data_subject_requests (id),
  -- Sem chave estrangeira: o evento é imutável e não pode ser alterado por uma eliminação de conta.
  actor_id uuid,
  from_status text,
  to_status text not null,
  created_at timestamptz not null default now()
);
alter table public.data_subject_request_events enable row level security;
create policy dsr_events_read_platform on public.data_subject_request_events for select to authenticated
  using (koinon_private.is_platform_administrator());
create policy dsr_events_read_own on public.data_subject_request_events for select to authenticated
  using (exists (select 1 from public.data_subject_requests r
                  where r.id = request_id and r.requester_id = koinon_private.current_identity_id()));
revoke all on public.data_subject_request_events from public, anon, authenticated;
grant select on public.data_subject_request_events to authenticated;
create trigger dsr_events_immutable before update or delete on public.data_subject_request_events
  for each row execute function koinon_private.legal_immutable();

create function public.submit_data_subject_request(p_type text, p_scope text, p_organization_id uuid, p_details text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := koinon_private.current_identity_id();
  v_id uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if p_scope = 'account' then
    if p_organization_id is not null then raise exception 'invalid scope'; end if;
  else
    -- O titular só abre pedido sobre uma igreja da qual participa (vínculo ativo); nunca sobre outra organização.
    -- Consulta direta, fora do portão de aceite: exercer um direito não pode depender de ter aceitado os termos.
    if p_organization_id is null or not exists (
         select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
          where m.organization_id = p_organization_id and m.user_id = v_user and m.active and o.status = 'active') then
      raise exception 'organization not available';
    end if;
  end if;
  if (select count(*) from public.data_subject_requests
       where requester_id = v_user and status not in ('completed', 'denied', 'cancelled')) >= 5 then
    raise exception 'too many open requests';
  end if;
  insert into public.data_subject_requests (requester_id, organization_id, request_type, scope, details)
  values (v_user, p_organization_id, p_type, p_scope, nullif(btrim(p_details), ''))
  returning id into v_id;
  insert into public.data_subject_request_events (request_id, actor_id, from_status, to_status)
  values (v_id, v_user, null, 'received');
  return v_id;
end$$;
revoke all on function public.submit_data_subject_request(text, text, uuid, text) from public, anon, service_role;
grant execute on function public.submit_data_subject_request(text, text, uuid, text) to authenticated;

create function public.cancel_data_subject_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := koinon_private.current_identity_id();
  v_old text;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select status into v_old from public.data_subject_requests
   where id = p_request_id and requester_id = v_user for update;
  if not found or v_old in ('completed', 'denied', 'cancelled') then raise exception 'request not available'; end if;
  update public.data_subject_requests set status = 'cancelled', updated_at = now(), resolved_at = now() where id = p_request_id;
  insert into public.data_subject_request_events (request_id, actor_id, from_status, to_status)
  values (p_request_id, v_user, v_old, 'cancelled');
end$$;
revoke all on function public.cancel_data_subject_request(uuid) from public, anon, service_role;
grant execute on function public.cancel_data_subject_request(uuid) to authenticated;

-- Atendimento pela administração da plataforma. Registrar a conclusão não executa nenhuma eliminação:
-- a medida concreta (anonimizar, bloquear, eliminar) é feita pelo procedimento documentado, caso a caso.
create function public.platform_update_data_subject_request(p_request_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := koinon_private.current_identity_id();
  v_old text;
begin
  perform koinon_private.assert_platform_administrator();
  if p_status not in ('identity_verification', 'in_review', 'awaiting_controller', 'completed', 'denied') then
    raise exception 'invalid status';
  end if;
  if p_status in ('completed', 'denied') and coalesce(btrim(p_note), '') = '' then
    raise exception 'resolution note required';
  end if;
  select status into v_old from public.data_subject_requests where id = p_request_id for update;
  if not found or v_old in ('completed', 'denied', 'cancelled') then raise exception 'request not available'; end if;
  update public.data_subject_requests
     set status = p_status, updated_at = now(),
         resolution_note = case when p_status in ('completed', 'denied') then left(btrim(p_note), 1000) else resolution_note end,
         resolved_at = case when p_status in ('completed', 'denied') then now() else null end
   where id = p_request_id;
  insert into public.data_subject_request_events (request_id, actor_id, from_status, to_status)
  values (p_request_id, v_actor, v_old, p_status);
end$$;
revoke all on function public.platform_update_data_subject_request(uuid, text, text) from public, anon, service_role;
grant execute on function public.platform_update_data_subject_request(uuid, text, text) to authenticated;

-- Igrejas do titular para o formulário de pedidos. Fora do portão de aceite: só identifica onde o direito pode ser exercido.
create function public.my_request_organizations()
returns table (id uuid, name text) language sql stable security definer set search_path = '' as $$
  select o.id, o.name from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id
   where m.user_id = koinon_private.current_identity_id() and m.active and o.status = 'active'
   order by o.name;
$$;
revoke all on function public.my_request_organizations() from public, anon, service_role;
grant execute on function public.my_request_organizations() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. PORTÃO DE ACEITE NO BANCO (LEGAL 01B)
-- Toda autorização operacional (políticas RLS, RPCs `assert_*`, a leitura de vínculos feita pelo Flask com o token
-- do usuário e as Server Actions do Next) passa por is_non_anonymous(), que has_active_membership,
-- is_active_organization e is_platform_administrator já chamam. Acrescentar o portão ali reaproveita o
-- mecanismo existente: sem aceite exigido e vigente, esses helpers negam, então nenhuma tabela, RPC ou rota
-- protegida responde. Só estreita o acesso: nenhuma política ou permissão é afrouxada.
-- Continuam fora do portão (não usam esses helpers): current_identity_id, as RPCs de aceite e de pedidos de
-- titular, os vínculos de identidade/recuperação de conta e o logout.
-- ---------------------------------------------------------------------------------------------
create function koinon_private.legal_gate_ok() returns boolean language sql stable security definer set search_path = '' as $$
  -- Sem nenhuma versão vigente que exija aceite, nada é exigido (rápido: tabela minúscula).
  select not exists (select 1 from public.legal_document_versions v where v.acceptance_kind is not null and v.effective_at <= now())
      or not exists (select 1 from public.legal_pending_documents());
$$;
revoke all on function koinon_private.legal_gate_ok() from public, anon, service_role;
grant execute on function koinon_private.legal_gate_ok() to authenticated;

-- Mesma definição vigente (AUTH-01B.1: identidade canônica, não anônimo) + o portão.
create or replace function koinon_private.is_non_anonymous() returns boolean language sql stable security definer set search_path = '' as $$
  select koinon_private.current_identity_id() is not null
     and coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'false'
     and koinon_private.legal_gate_ok()
$$;

-- Única política operacional que não passa pelos helpers (lê só pelo UUID da identidade): restritiva, só estreita.
create policy connect_messages_legal_gate on public.connect_messages as restrictive for select to authenticated
  using (koinon_private.legal_gate_ok());
