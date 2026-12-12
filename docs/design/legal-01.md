# LEGAL 01 · Privacidade, Termos e Gestão de Consentimentos

Branch `launch/px-06-stabilization`. Entrega técnica e minutas; **não declara conformidade jurídica**. Pendências para o jurídico: `docs/legal/02-pendencias-aprovacao-juridica.md`.

## O que existe

| Área | Onde | Observação |
|---|---|---|
| Conteúdo legal versionado | `src/legal/` (`documents/*.ts`, `registry.ts`, `hash.ts`) | Código revisado. Hash = SHA-256 de documento + versão + seções (status e vigência ficam fora, então publicar uma minuta aprovada não muda o hash). Todos os documentos estão `draft`, sem vigência. |
| Páginas públicas | `/privacidade`, `/termos-de-uso`, `/cookies`, `/exclusao-de-dados` | Sem login; sumário, versão, vigência, histórico (`?versao=`), aviso de minuta, hash exibido. Links no login, na página inicial, no aceite, no rodapé e no menu da conta. |
| Registro de versões | `public.legal_document_versions` | Imutável, sem grant de escrita. **Vazio por desenho**: só a migration de publicação (depois da aprovação) passa a exigir aceite. |
| Aceite | `public.legal_acceptances`, RPC `accept_legal_document`, `legal_pending_documents` | Usuário vem da sessão (`koinon_private.current_identity_id()`), hora do servidor, hash conferido contra o registro, só a versão vigente mais recente. Sem IP/fingerprint/user-agent. `user_id` vira nulo se a conta for eliminada; a prova fica. |
| Exigência no servidor | `src/lib/legal/acceptance.ts` (`requireLegalAcceptance`) chamada em `requirePilotSession` e `requirePlatformAdministrator` | Vale para senha **e** Google/Firebase: a barreira está nas páginas protegidas, não no formulário de entrada. Falha fechada. |
| Tela de aceite | `/aceite` | Duas marcações **desmarcadas**: "Li e concordo com os Termos de Uso." e "Declaro que estou ciente da Política de Privacidade." Links abrem em nova aba (os dados da tela são preservados). A ação refaz a consulta no servidor e exige as duas. |
| Re-aceite | `material` na versão | Material → `/aceite` de novo; editorial/visual → linha com `material=false`, ninguém repete. |
| Cookies | `src/lib/consent/`, `components/legal/cookie-consent.tsx` | Banner global (Aceitar todos / Recusar opcionais / Personalizar, mesmo botão e destaque, link para a política). Categorias reais apenas: **necessários** e **preferências opcionais**. Análise e marketing não existem no código e não aparecem. Escolha no cookie `s23_consent` (versão da política + escolha), sem enviar ao servidor. Revogar apaga o item opcional (`koinon:workspace:sidebar-collapsed:v1`). Recusa não bloqueia nada. |
| Preferência de menu lateral | `area-shell-client.tsx` | Passou a só gravar/ler `localStorage` com a autorização de preferências; sem ela, vale só na memória da sessão. (Arquivo compartilhado com o Codex: edição mínima, 3 trechos.) |
| Direitos do titular | `/meus-dados` (exige login, **não** exige aceite), RPC `submit/cancel_data_subject_request`, `platform_update_data_subject_request` | Escopos distintos: conta, vínculo com igreja, registros da igreja. Nada é apagado automaticamente. Limite de 5 abertos, um por tipo+escopo+igreja. Procedimento em `docs/legal/06-…`. |
| Minutas internas | `docs/legal/01…06` | Inventário, pendências, contrato, DPA, termo da Evolution (que **não** foi habilitada), procedimento. |

## Decisões e limites

- **Cadastro**: a plataforma não tem cadastro aberto de usuários (acesso por convite). "Cadastro e primeiro acesso" é, portanto, o `/aceite` no primeiro acesso autenticado. O formulário público de visitantes (`/f/[slug]`) ganhou o link da Política; o visitante não é usuário e não aceita Termos.
- **Consentimento promocional**: não aplicável (não existe comunicação promocional ao usuário). Não foi criado.
- **Barreira**: está nas portas de entrada do Next. Server Actions de módulos e chamadas diretas à API do Supabase por quem já tem token **não** passam pelo portão (as páginas, sim). Fechar isso no banco exigiria alterar as políticas de todos os módulos e ficou fora do escopo.
- **Falha fechada**: se `legal_pending_documents()` falhar, o usuário vai para `/aceite` com mensagem de indisponibilidade. A migration deve ser aplicada **antes** deste código (com a tabela vazia nada é exigido).
- **Sem efeito até publicar**: enquanto `legal_document_versions` estiver vazia, ninguém é bloqueado. Nada foi aplicado em banco hospedado.
- **Hash e código**: se o hash do banco não bate com o texto do código, o documento fica "indisponível" e não pode ser aceito.
- **Retenção, canal público, encarregado, CNPJ**: pendentes e visíveis nas páginas.

## LEGAL 01B · identidade e portão no banco

- **FKs canônicas**: `legal_acceptances.user_id` e `data_subject_requests.requester_id` agora referenciam `koinon_private.identities(id)` (`on delete set null`, mesma retenção de evidência); `auth_01b1_identity.sql` espera 33 FKs canônicas (31 + 2) e continua barrando `auth.users`. A migration ainda não foi aplicada em lugar nenhum, então foi corrigida no próprio arquivo.
- **Portão no banco**: `koinon_private.legal_gate_ok()` dentro de `is_non_anonymous()` (reaproveita os helpers; só estreita) + política restritiva em `connect_messages`, única que não passa pelos helpers. Sem versão vigente que exija aceite, nada muda.
- **Preservados sem aceite**: páginas legais, `/aceite`, logout, `/meus-dados` (`my_request_organizations`, `submit_data_subject_request` sem helper), vínculo de identidade.
- **Flask**: não há regra duplicada; `require_tenant` lê o vínculo com o token do usuário e o banco o esconde sem aceite (403).
- **Prévia**: `/visual-test/aceite` (só `NODE_ENV=development`, componente real `AcceptanceCard`, dados sintéticos, sem escrita).
- **Limite conhecido**: RPCs `security definer` que não usam nenhum helper de autorização não são cobertas pelo portão; ver pendências.

## Verificado (local, 2026-12-11)

- `npx vitest run` dos testes novos: 30 passando (hash, minutas sem dados inventados, consentimento, portão, ação de aceite, migration, pedidos). Suíte completa: ver HANDOFF.
- `npx tsc --noEmit` e `npm run lint`: sem erros.
- Playwright `tests/legal-01.spec.ts` (11 testes, servidor próprio na porta 3101): páginas públicas, links, banner (texto, mesmo destaque, nada opcional antes da autorização, recusa, personalização, revogação), sem rolagem lateral a 320/390 px.
- **Não executado**: `supabase/tests/legal_01.sql` (sem Docker local; ligado em `ci.yml`, a primeira execução é o CI) e o fluxo autenticado de aceite/Google ponta a ponta (exige a pilha Supabase descartável do CI).

## Coordenação

Nenhum arquivo do worktree do Codex foi alterado. Atenção: a porta 3000 desta máquina servia o worktree do Codex; os testes de LEGAL 01 usaram a porta 3101.
