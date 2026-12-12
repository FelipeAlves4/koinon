# SALMO23 · ME 02 — Community Shell e onboarding

**Branch:** `feature/member-experience-01`, sobre a ME 01 aprovada (`b63eb79`, documentação `c6e23c3`, CI `48703314730`). **Estado:** GO técnico para revisão da ME 03. [CI `48712750299`](https://github.com/FelipeAlves4/koinon/actions/runs/48712750299), commit `300c943`: quatro jobs verdes. Nenhum deploy, merge ou migration remota.

## Decisões de experiência

- O Shell usa a paleta Salmo23 e uma hierarquia editorial: saudação como título, nome da igreja no cabeçalho, conteúdo em seções com divisórias discretas. A Home não inventa métricas, avisos nem eventos.
- A barra inferior contém **Início** e **Perfil**, os únicos destinos disponíveis. Avisos, Agenda e Eventos aparecem como informação contextual de preparação, sem links ativos. Isso evita cinco alvos apertados a 320 px e entradas que levariam a telas sem função. O mesmo par de destinos aparece no cabeçalho desktop.
- Em contas com mais de um vínculo, o seletor faz uma navegação GET com `org`. O servidor resolve o ID contra `my_member_churches`; um ID sem vínculo produz estado indisponível, sem conteúdo da igreja anterior. A página de Perfil mostra só nome próprio, e-mail da conta, igreja ativa e lista de igrejas autorizadas. Correções de People continuam com a equipe da igreja.
- Estados de acesso pendente, rejeitado, revogado, igreja indisponível, erro de consulta e carregamento têm texto específico. O tour falhar não impede o uso da comunidade.
- O protótipo de `/visual-test/member-experience-02` usa dados sintéticos apenas em desenvolvimento e retorna 404 em produção.

## Product Tour

`MEMBER_WELCOME_TOUR` define ID, versão e quatro alvos estáveis (`home-title`, `church`, `help`, `profile`). O componente `MemberProductTour` recebe progresso do servidor e oferece avançar, voltar, pular, concluir, Escape e reinício pelo Perfil. O coach mark é não modal; mantém a navegação disponível, move o foco ao título, o devolve ao elemento anterior quando termina e se reposiciona. O movimento respeita `prefers-reduced-motion`.

A migration `20261218120000_member_experience_02.sql` guarda `(identity_id, tour_id, version)` com status e passo. RLS permite leitura só da própria identidade; nenhuma escrita direta é concedida ao cliente. A RPC `save_member_tour_progress` resolve a identidade canônica no banco, valida campos e exige ao menos um acesso de membro ativo. Conclusão ou pulo não reabrem automaticamente na mesma versão; uma versão nova constitui um estado independente. O servidor limita a ação ao tour conhecido.

## Acesso e limites

`getMemberCommunityContext` consulta `my_member_churches` sob a sessão SSR existente, valida a igreja selecionada e só depois renderiza o Shell. A revogação, suspensão e o filtro de People permanecem nos contratos da ME 01. O Perfil não consulta tabelas pastorais nem recebe objetos de People além do DTO mínimo. O link para `/area` só é apresentado quando já existe vínculo pastoral; a rota mantém sua própria autorização.

Não foram iniciadas ME 03/04, PWA, notificações, RSVP, publicação de conteúdo, Firebase ou alterações na branch PX 06. Na integração futura com PX 06, revisar conflitos em `ci.yml`, estilos globais, layout da área e mudanças de autenticação antes de mesclar; esta branch não incorporou o trabalho paralelo.

## Evidência e verificação

As [capturas sintéticas](../evidence/member-experience-02/) cobrem Home a 320, 390, 768, 1280 e 1600 px; tour, múltiplas igrejas, pendência, erro, carregamento e zoom CSS de 200% a 390 px. As [14 capturas autenticadas](../evidence/member-experience-02/authenticated/) do CI mostram Home e Perfil nos cinco tamanhos, além de tour, pendência, troca e revogação. Home e Perfil em 390 px e Perfil em 320/1280 px foram inspecionados visualmente. O teste aguarda o título da tela antes de capturar; isso corrigiu a primeira rodada, que tinha fotografado o estado de carregamento. O zoom CSS automatizado verifica reflow, mas não substitui zoom real em dispositivo. A barra usa `safe-area-inset-*`; aparelho com notch e teclado virtual ainda exigem validação física.

Contraste calculado pelos tokens usados: Deep/Ivory **13,22:1**, texto secundário/Ivory **6,06:1**, branco/verde de ação **6,40:1**. Não há uso de Emerald com texto branco normal.

| Critério | Evidência / estado |
| --- | --- |
| Reflow, overflow, foco, teclado, alvos de toque, reduced motion | `tests/member-experience-02-visual.spec.ts` 1/1 local; larguras 320/390/768/1280/1600 sem overflow, zoom CSS 200%, foco de skip link, alvos ≥44 px e reduced motion. |
| Tour persistente, reinício, pulo, Escape, retorno de foco, sessão, troca e revogação | `tests/member-experience-02-auth.spec.ts` 1/1 no Auth descartável; Home/Perfil nos cinco tamanhos sem overflow. Logout confirma que rota protegida retorna ao login. Expiração temporal de token não foi simulada separadamente. |
| RLS, identidade, versões, escrita negada, outro usuário e revogação | `supabase/tests/member_experience_02.sql` com rollback passou no banco Auth descartável; `isolated-sql` verde. O teste de FKs canônicas foi atualizado para conferir a nova FK separadamente. |
| Typecheck, lint, build, Vitest, regressão ME 01 e quatro jobs | `quality` verde: 44 arquivos/194 testes Vitest, typecheck, lint e build. Playwright ME 01 2/2 passou. `auth-stack-smoke`, `isolated-sql` e `infrastructure` verdes no [CI final](https://github.com/FelipeAlves4/koinon/actions/runs/48712750299). Localmente, 192 Vitest passaram e a suíte Flask não iniciou neste host; ela passou no CI com dependências instaladas. |

**GO técnico para revisão da ME 03:** quatro jobs verdes, captura autenticada revisada e contratos de identidade/tenant exercitados. **NO-GO para publicação** enquanto restarem os bloqueios da ME 01: política de titularidade, menores, limites de Auth e teste em aparelho físico. ME 03 não foi iniciada.
