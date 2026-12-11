# SALMOS23 · ME 01 — identidade e acesso à comunidade

**Status:** implementação validada na branch `feature/member-experience-01`, base `167b372`. [CI `48671098782`](https://github.com/FelipeAlves4/koinon/actions/runs/48671098782) no commit `af970fb`: quatro jobs verdes. Não houve deploy, merge, migration remota ou habilitação de Firebase.

## Escopo implementado

- Convite de igreja com token aleatório de 128 bits, validade máxima de 30 dias e revogação. O gestor cria links válidos por sete dias na interface. A prévia pública mostra apenas o nome da igreja; convite desconhecido, vencido, revogado e igreja suspensa compartilham o estado indisponível.
- Conta por Supabase Auth SSR, login existente com retorno seguro à origem, logout existente e recuperação de senha pelo Auth. Conta criada não recebe vínculo automaticamente.
- Solicitação autenticada sem acesso operacional; estado próprio disponível mesmo sem membership administrativo. O gestor revisa, verifica presencialmente ou por documento, associa a People existente ou cria uma nova pessoa na congregação autorizada. Repetir solicitação ou aprovação não duplica vínculo. Rejeição e revogação são auditadas.
- `/comunidade` autentica, consulta apenas vínculos de membro ativos, permite escolha quando há mais de uma igreja e mostra o estado pendente, rejeitado, revogado ou indisponível. Esta fase ainda não apresenta avisos, agenda, eventos, notificações ou tours reais. Conta com papel pastoral mantém acesso à `/area`.
- `/area/membros` oferece fila de revisão, convites e revogação somente a gestor. `/platform` e `/area` preservam as proteções existentes; o papel de membro não é adicionado a `organization_memberships`.

## Arquitetura e autorização

`src/lib/auth/session.ts` continua resolvendo a identidade canônica; `createClient()` continua usando JWT do usuário e RLS. A triagem do Proxy foi estendida a `/comunidade`, mas toda leitura e mutação também valida sessão e escopo no servidor/banco. Firebase permanece sujeito às flags e não foi habilitado.

`20261217120000_member_experience_01.sql` adiciona `member_invites`, `member_access_requests`, `member_access` e `member_access_audit`. FKs compostas impedem cruzamento de People e convites entre igrejas; `unique(organization_id,identity_id)` limita pedidos/vínculos por conta e igreja; `unique(organization_id,person_id)` impede que duas contas assumam a mesma pessoa. A associação a People exige decisão de gestor diferente do solicitante e método de verificação registrado. O procedimento é transacional e a inserção de nova pessoa usa o bloqueio por igreja já adotado pelo fluxo de formulário público. Nenhum consentimento é inserido.

| Contrato | Quem pode chamar | Garantia |
| --- | --- | --- |
| `member_invite_preview` | Público | Retorna apenas igreja e validade de token ativo; nenhum ID ou possível People. |
| `create_member_invite`, `revoke_member_invite` | Gestor ativo da igreja | Organização ativa, prazo limitado e auditoria. |
| `request_member_access` | Identidade canônica autenticada | Token válido, igreja ativa, uma solicitação por conta/igreja; não mostra possíveis duplicatas. |
| `review_member_access` | Gestor ativo diferente do solicitante | Verificação explícita, People do mesmo tenant ou novo registro aprovado; repetição idempotente. |
| `revoke_member_access` | Gestor ativo | Bloqueio imediato por consulta de vínculo em cada request e auditoria. |
| `my_member_churches`, `my_member_access_state` | Própria identidade | DTO mínimo, nenhuma leitura de People, anotações, jornadas ou finanças. |
| `has_member_access` | Identidade autenticada | Retorna somente se o vínculo está ativo, a pessoa não está arquivada e a igreja está ativa. |

Todas as novas tabelas têm RLS; `anon` não lê tabelas nem cria solicitações. O solicitante lê apenas suas solicitações; acesso ativo é exposto ao membro por RPC mínima, não por SELECT de `member_access`. Gestores leem apenas dados da própria igreja. Escritas diretas são revogadas; mutações passam por funções estreitas. IDs enviados pelo browser nunca concedem acesso por si.

## Fluxos funcionais

1. Gestor autenticado abre **Acessos de membros**, cria convite e entrega URL/QR pelo canal escolhido pela igreja. QR do convite pode codificar apenas `/convite/{slug}`; nenhum QR novo é armazenado nesta fase.
2. Pessoa abre convite, cria conta ou usa login existente. Se o Auth pedir confirmação de e-mail, o callback retorna ao convite. O e-mail confirmado apenas prova posse da conta, não titularidade de People.
3. Pessoa informa nome e solicita acesso. A Home mostra pendência sem revelar cadastros correlatos.
4. Gestor confere titularidade fora do sistema, busca People na própria igreja e aprova vínculo existente, ou escolhe congregação para novo registro. Duplicata exata de nome bloqueia criação nova e exige revisão. Pode rejeitar sem fornecer dados de terceiros ao solicitante.
5. Membro entra em `/comunidade`; ao revogar vínculo ou suspender igreja, o conteúdo deixa de ser retornado mesmo com sessão aberta. Se houver dois vínculos ativos, aparece seletor de igreja. Papel pastoral, se houver, conserva `/area` de forma separada.

## Evidência visual

Protótipo de desenvolvimento em `/visual-test/comunidade`, com dados sintéticos e três estados navegáveis (aprovado, pendente, duas igrejas). A rota retorna 404 fora de desenvolvimento. Capturas em [320 px](../evidence/member-experience-01/community-320.png), [390 px](../evidence/member-experience-01/community-390.png), [768 px](../evidence/member-experience-01/community-768.png) e [1280 px](../evidence/member-experience-01/community-1280.png). Playwright verificou ausência de overflow horizontal nesses quatro tamanhos. A composição final da Home e da barra de cinco destinos pertence à ME 02; o protótipo ME 01 não apresenta módulos vazios como se estivessem ativos.

As decisões derivadas das quatro imagens anexadas (Blinkist, Revolut, Klarna e Stoic) foram registradas em [member-experience-roadmap.md](member-experience-roadmap.md). Nenhuma imagem de referência foi incorporada ao produto.

## Testes e evidências

| Verificação | Estado |
| --- | --- |
| Vitest: retorno seguro após login e shell por igreja | 1/1 e 3/3 locais passaram; suíte frontend completa passou no job `quality`. |
| Playwright: protótipo 320/390/768/1280, navegação entre estados | 1/1 local passou; capturas acima. |
| Typecheck, lint, build | Passaram no job `quality`; typecheck e build também passaram localmente. |
| SQL transacional: duas igrejas, conta sem vínculo, repetição, revisão, rejeição, revogação, expirado/suspenso, papel misto, isolamento e ausência de consentimento automático | `supabase/tests/member_experience_01.sql` passou no banco descartável. Corrida de aprovação concorrente passou. |
| Playwright autenticado: criação, login/logout, solicitação, aprovação, API pastoral negada, outro tenant, revogação e recuperação | `tests/member-experience-auth.spec.ts`: 2/2 passaram no CI descartável. O teste navega completamente ao login antes de preencher; a corrida do próprio teste foi eliminada. |
| Quatro jobs existentes do CI | `isolated-sql`, `quality`, `auth-stack-smoke` e `infrastructure` verdes em [`48671098782`](https://github.com/FelipeAlves4/koinon/actions/runs/48671098782). O job autenticado também passou os E2E anteriores e a simulação de rollout. |

## Limitações e riscos restantes

- O método de verificação é atestado pelo gestor; o sistema não deve guardar cópia de documento nesta fase. A política operacional da igreja para confirmar titularidade ainda precisa ser escrita antes do lançamento público.
- A tela de revisão permite busca de People pelo nome, limitada a 30 resultados por consulta. Casos ambíguos exigem revisão manual; o cadastro de uma pessoa com mesmo nome normalizado é bloqueado. Nenhuma correspondência é mostrada ao solicitante.
- O QR do convite reutiliza `SignupQr` e só aparece quando `KOINON_APP_ORIGIN` é uma origem pública válida. Sem essa configuração, o painel mostra o caminho do convite e explica a ausência de endereço completo. O código contém somente a URL do token, sem ID operacional.
- Limites de taxa do Supabase Auth protegem criação/recuperação de conta conforme configuração do ambiente. Validar limites e logs do provedor antes de publicar convites amplamente.
- Menores não recebem fluxo específico de autocadastro; a equipe deve restringir convites até política de responsável e privacidade aprovada.
- A experiência visual completa, central de notificações, agenda/eventos e tours ficam em ME 02–04. Não estão simulados na área autenticada.
- A validação mobile foi em screenshots e browser automatizado. Permanecem pendentes aparelho físico, teclado virtual, leitor de tela e homologação de e-mail em ambiente real.

**Aceite ME 01:** **GO técnico** para revisão humana do planejamento da ME 02: quatro jobs verdes, fluxo autenticado e isolamento entre igrejas exercitados, sem escalada observada. **NO-GO para publicação** até política de verificação de titularidade, menores, limites do Auth e testes em dispositivo real serem aprovados. A ME 02 não foi iniciada.
