# ME 03B · Checkpoint visual: Shell e Home

**Estado:** aguardando avaliação do usuário. Branch `feature/member-experience-01`. Avisos, notificações, perfil e tour não foram redesenhados nesta etapa. Nenhuma alteração em Auth, RPC, RLS, migration, backend ou branch comercial.

O Shell compartilhado tem cabeçalho mais compacto, iniciais da igreja quando não há logo, sino com o contador real já existente, navegação inferior com safe area e layout desktop mais amplo. A Home compartilhada usa saudação com o nome real, comunicado destacado apenas quando houver, links para Avisos, Notificações e Perfil, lista recente e estados de vazio/erro. Todos os destinos já existiam. O tour da ME 02 mantém os alvos `home-title`, `church`, `profile` e `help`.

A prévia de desenvolvimento em `/visual-test/member-experience-03?view=home` renderiza `CommunityShell` e `CommunityHomeView`, os mesmos componentes da rota autenticada `/comunidade`. Os dados da prévia são sintéticos e não persistem. O backend autenticado não roda localmente neste host sem Docker/PostgreSQL; sua última validação funcional segue no CI ME 03 `48764761962` antes deste checkpoint visual.

Verificação local: `npm run typecheck`, ESLint dos componentes e fixture, `git diff --check`; Playwright Chromium nas larguras 320, 390 e 1440 sem overflow ou erro de página; navegação mobile para Avisos conferida. Capturas em `docs/evidence/member-experience-03b/home-390.png` e `home-1440.png`. O teste em aparelho físico, leitor de tela e o fluxo autenticado nesta nova composição permanecem pendentes. Não foi iniciado CI para este checkpoint visual.
