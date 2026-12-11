# SALMO23 · ME 02 — Community Shell e onboarding

**Branch:** `feature/member-experience-01`, sobre a ME 01 aprovada (`b63eb79`, documentação `c6e23c3`, CI `48703314730`). **Estado:** implementação e validação em andamento; preencher o CI final antes do aceite. Nenhum deploy, merge ou migration remota.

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

As [capturas sintéticas](../evidence/member-experience-02/) cobrem Home a 320, 390, 768, 1280 e 1600 px; tour, múltiplas igrejas, pendência, erro, carregamento e zoom CSS de 200% a 390 px. O Playwright autenticado gera no CI capturas da Home e Perfil nos cinco tamanhos, além de tour, pendência, troca e revogação. O zoom CSS automatizado verifica reflow, mas não substitui zoom real em dispositivo. A barra usa `safe-area-inset-*`; aparelho com notch e teclado virtual ainda exigem validação física.

| Critério | Evidência / estado |
| --- | --- |
| Reflow, overflow, foco, teclado, alvos de toque, reduced motion | `tests/member-experience-02-visual.spec.ts`; revisão local e CI pendentes de resultado final. |
| Tour persistente, reinício, pulo, Escape, sessão, troca e revogação | `tests/member-experience-02-auth.spec.ts` na pilha Auth descartável; resultado pendente. |
| RLS, identidade, versões, escrita negada, outro usuário e revogação | `supabase/tests/member_experience_02.sql` com rollback; resultado pendente. |
| Typecheck, lint, build, Vitest, regressão ME 01 e quatro jobs | Resultado final pendente. |

**GO técnico para revisão da ME 03** somente após os quatro jobs verdes, capturas autenticadas revisadas e critérios acima confirmados. **NO-GO para publicação** enquanto restarem os bloqueios da ME 01: política de titularidade, menores, limites de Auth e teste em aparelho físico.
