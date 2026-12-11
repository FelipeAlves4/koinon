# Handoff entre agentes

## 2026-12-11 · Congelamento para lançamento: ME 03B e tour do gestor

- Correção e plano de integração em `docs/design/member-experience-launch-finalization.md`. O CI `48832678780` teve `quality`, `isolated-sql` e `infrastructure` verdes; `auth-stack-smoke` falhou no seletor duplicado `Visitante Alfa Dois` do teste ME 02. O seletor foi limitado à região de identidade. A marca aprovada agora tem fundo verde profundo nos cabeçalhos claros, sem modificar o PNG.
- O componente `MemberProductTour` da ME 02 também atende gestor: passos curtos sobre links reais de Pessoas, Cuidado Pastoral, Jornadas, Automações, Comunicação e Connect apenas quando habilitado. A migration `20261221120517_manager_product_tour.sql` grava progresso na tabela existente por identidade, igreja e versão, com autorização de gestor na RPC. Reinício voluntário fica no menu da conta. SQL e Playwright autenticado foram ampliados; a prévia sintética `?view=manager-tour` usa o mesmo componente e os mesmos links.
- Build, typecheck, ESLint direcionado, Playwright local do tour em 320/390/1440 e capturas novas passaram. Capturas em `docs/evidence/member-experience-launch/`. O teste SQL e a regressão autenticada da nova migration dependem do próximo CI. Não houve merge, deploy, alteração da branch comercial ou ME 04.
- A branch comercial consultada estava em `7a74902`, com LEGAL 01C ativo como contrato e migrations concorrentes em `20261217120000` e `20261219120000`. Não mesclar enquanto os contratos estiverem mudando. Após congelamento, conferir migrations aplicadas, ordenar arquivos sem renomear versões já aplicadas, preservar identidade canônica, portão LEGAL e ajustes de consentimento no `area-shell-client.tsx`; testar em banco descartável antes de qualquer publicação.

## 2026-12-11 · ME 03B, identidade oficial e experiência final

- Entrega visual sobre o checkpoint aprovado `35a5497`, na branch `feature/member-experience-01`. Relatório de decisões, aceite e limites: `docs/design/member-experience-03b-final.md`. As capturas finais estão em `docs/evidence/member-experience-03b/final/`; a prévia dev-only em `/visual-test/member-experience-03` tem Home, Avisos, detalhe, notificações, perfil, gestor, Splash, skeletons e tour com dados sintéticos.
- O PNG oficial do Bom Pastor substitui o símbolo de infinito no componente `Brand`, nos ícones, no Shell, no tour e no Splash. Login, recuperação, convite, página pública, demonstração, sidebar do gestor e administração global usam a marca compartilhada. Home/Avisos/detalhe/notificações/perfil da prévia e das rotas reais compartilham os componentes de apresentação.
- `MemberSplash` reproduz uma vez por sessão sem espera artificial; `MemberSkeleton` cobre cinco rotas via `loading.tsx`; ambos respeitam movimento reduzido. Gestor: editor e prévia compartilhados, horário de Brasília convertido para UTC na ação existente e confirmação em diálogo. Sem mudanças em Auth, RPC, RLS, migration, backend ou branch comercial.
- Verificação local: build, typecheck, ESLint direcionado, Vitest da conversão de data (2/2) e Chromium em 320/390/768/1440 (36 combinações, sem overflow/erro de página). As ações autenticadas da ME 03 tiveram CI verde antes do redesign (`48764761962`); verificar o novo CI desta entrega para regressão de interação. Aparelho real, leitor de tela e teclado virtual não verificados.
- Integração comercial: revisar colisões de prefixo `20261217120000` e `20261219120000` sem renomear migrations já aplicadas, preservar o contrato Auth único da ME 01 e reconciliar `Brand`/ícones/estilos no merge. Não iniciar ME 04 nem deploy. **GO para avaliação visual; NO-GO para publicação comercial** pelos bloqueios operacionais registrados na ME 01–03 e teste em dispositivo real.

## 2026-12-11 · ME 03B, checkpoint visual pendente de aprovação

- Shell e Home do membro redesenhados nos componentes compartilhados `CommunityShell` e `CommunityHomeView`; a fixture ME 03 renderiza ambos. Detalhes e limites em `docs/design/member-experience-03b-checkpoint.md`; capturas 390/1440 em `docs/evidence/member-experience-03b/`.
- Typecheck, ESLint e verificação Playwright local em 320/390/1440 passaram sem overflow; navegação mobile para Avisos funcionou. CI do redesign e aparelho real pendentes. Preview em `/visual-test/member-experience-03?view=home` no servidor `next dev` local. Parar para avaliação antes de alterar Avisos, Notificações, Perfil ou Product Tour.

## 2026-12-11 · Member Experience 03 (`feature/member-experience-01`)

- Relatório e aceite em `docs/design/member-experience-03.md`; 28 capturas autenticadas sintéticas em `docs/evidence/member-experience-03/authenticated/`. Entregues editor e prévia pastoral, publicação/arquivo auditados, audiência por igreja/congregação, Home e lista de avisos, detalhe, central interna com contador, leitura individual/geral, paginação e estados de indisponibilidade. Sem envio externo ou fan-out.
- [CI final `48764761962`](https://github.com/FelipeAlves4/koinon/actions/runs/48764761962) em `7681060`: quatro jobs verdes. Playwright ME 03 2/2, ME 02 1/1, ME 01 2/2; SQL ME 03 e corrida de publicação passaram. A correção final do foco após fechar o tour foi validada. Capturas de manager 320, avisos 390 e notificações 390 revisadas; demais tamanhos foram gerados por teste autenticado.
- **Checkpoint de avaliação visual:** servidor `next dev --hostname 0.0.0.0` na porta 3000; `/visual-test/member-experience-03?view=manager` (gestor) e `?view=home` (membro), com links para editor, prévia, avisos, detalhe, notificações e perfil. Dados sintéticos, sem persistência; essa rota só existe em desenvolvimento. Celular na mesma rede: IP local atual `192.168.18.22`, que pode mudar. O runtime autenticado local não está disponível neste host sem Docker/PostgreSQL. O CI validou os fluxos reais em pilha descartável.
- **Integração pendente:** colisão preexistente `20261217120000` entre ME 01 e PX 06; a branch comercial também usa `20261219120000`, portanto conferir o arquivo concorrente antes do merge. Não renomear migrations já aplicadas nem mesclar branches agora. Preservar o contrato único de identidade/Auth da ME 01 na frente comercial. Nenhum merge, deploy, migration remota, ME 04 ou redesign. **GO apenas para avaliação visual; NO-GO comercial** até os bloqueios da ME 01 e revisão de integração/aparelho real.

## 2026-12-11 · Member Experience 02 (`feature/member-experience-01`)

- Base ME 01 preservada (`b63eb79`, `c6e23c3`, CI `48703314730`). Relatório e critérios em `docs/design/member-experience-02.md`; capturas em `docs/evidence/member-experience-02/` (11 de fixture dev e 14 autenticadas sintéticas). Nenhum merge, deploy, migration remota, Firebase, ME 03/04 ou alteração na branch PX 06.
- Entregue: Shell editorial mobile-first com igreja ativa e troca autorizada, Início/Perfil como navegação progressiva, Home sem conteúdo inventado, Perfil com DTO próprio e ações de conta existentes, estados de acesso/erro/carregamento e tour contextual de quatro passos. A migration aditiva guarda progresso versionado por identidade com RLS de leitura própria e escrita por RPC que exige acesso de membro ativo.
- [CI final `48712750299`](https://github.com/FelipeAlves4/koinon/actions/runs/48712750299) no commit `300c943`: `quality`, `isolated-sql`, `auth-stack-smoke` e `infrastructure` verdes. Vitest 194/194; typecheck, lint e build verdes; SQL ME 02 com rollback, Playwright autenticado ME 02 1/1 e regressão ME 01 2/2 passaram. O E2E valida tour, retorno de foco no Escape, troca de igreja, revogação, logout e Home/Perfil sem overflow a 320/390/768/1280/1600. Capturas autenticadas revisadas em Home/Perfil 390 e Perfil 320/1280; a primeira tentativa capturava o loading e foi corrigida com espera pelo título.
- Local: teste visual 1/1, typecheck/lint/build passaram; Vitest 192 passaram e uma suíte de integração Flask não iniciou sem a dependência local (passou no CI). Contraste dos pares principais 13,22:1, 6,06:1 e 6,40:1. Zoom automatizado é CSS; aparelho físico, teclado virtual, leitor de tela e expiração temporal de token seguem sem prova específica.
- **GO técnico para revisão da ME 03; NO-GO para publicação** pelos bloqueios da ME 01: política de titularidade, menores, limites do Auth e teste em dispositivo real. Na futura integração com PX 06, revisar conflitos de `ci.yml`, estilos, layout e autenticação sem mesclar as branches automaticamente.

## 2026-12-10 · Member Experience 01 (`feature/member-experience-01`)

- Base aprovada `167b372`. Plano conceitual `docs/design/member-experience-roadmap.md`; implementação e matriz de evidência `docs/design/member-experience-01.md`.
- Convite revogável por igreja, conta Supabase Auth SSR, solicitação sem autoaprovação, revisão humana, vínculo People aprovado, revogação e comunidade mínima com seleção de igreja. Migrations somente versionadas para banco descartável; Firebase não habilitado. `/area` e `/platform` preservados.
- Referências Blinkist, Revolut, Klarna e Stoic recebidas e decisões extraídas no roadmap. Protótipo dev-only capturado em 320/390/768/1280 com dados sintéticos em `docs/evidence/member-experience-01/`.
- [CI final `48703314730`](https://github.com/FelipeAlves4/koinon/actions/runs/48703314730) em `b63eb79`: quatro jobs verdes (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`). SQL de ME 01 e corrida de aprovação passaram; Playwright autenticado ME 01 2/2, incluindo login após convite, aprovação, revogação e recuperação. Protótipo visual local 320/390/768/1280 sem overflow. O teste aguarda a navegação completa antes de preencher e a conclusão observável das ações do gestor.
- **GO técnico da ME 01 para revisão humana da próxima fase; ME 02 não iniciada. NO-GO para publicação** até política operacional de titularidade/menores, revisão de limites do Auth e dispositivo real. Relatório em `docs/design/member-experience-01.md`. Sem deploy, merge, banco remoto ou VPS.

## 2026-12-10 · Pre-Launch Remediation 01 (`launch/pre-launch-remediation-01`)

- Base `18f7d3f`, relatório independente `review/pre-launch-technical-01` @ `9857ff3`. Escopo A2/A3/A4 apenas. Relatório: `docs/reviews/pre-launch-remediation-01.md`.
- Migration aditiva distingue criação/repetição de jornada sob trava por chave; cadastro manual verifica contato e insere sob trava por organização compartilhada com Forms; navegação do Perfil atualiza `aria-current` e o teste não ignora falha. Sem UNIQUE de contato e sem mesclar registros.
- Testes locais direcionados: 15 Vitest passaram e lint dos arquivos TS alterados passou; typecheck local bloqueado por `qrcode-generator` ausente no `node_modules` deste host. [CI do código `91dcff8`](https://github.com/FelipeAlves4/koinon/actions/runs/48609742012): quatro jobs verdes (`isolated-sql`, `quality`, `infrastructure`, `auth-stack-smoke`), incluindo typecheck, build, E2E autenticado, axe e SQL em banco descartável. As corridas provaram no PostgreSQL uma jornada/tarefa com `created` + `idempotent_retry` e uma pessoa com `saved` + `duplicate`. GO para validação humana da remediação; NO-GO comercial permanece. Nenhuma migration remota, merge, PR ou deploy.

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-10 · Product Experience 05 · Desempenho, acessibilidade e confiabilidade (branch `launch/product-experience-05`)

- Base `31cf3f0` (PX 04). Documento: `docs/design/product-experience-05.md`; evidências `docs/evidence/product-experience-05/`. Só interface, testes e CI; sem backend, auth, RLS, migrations, consentimento, flags, PR ou merge.
- Entregue: medição de produção autenticada (`scripts/ux/perf-measure.mjs` + proxy TLS descartável, porque o app recusa Supabase http em produção), CLS da Central 0,156 → 0,054 e do Connect 0,255 → 0,012 (mobile limitado), gráficos da demo lazy, texto < 14 px em rotas autenticadas 164 → 29 (390 px), axe autenticado (67 varreduras; 49 sérios → 0 após correções, portão `KOINON_AXE_GATE=true` no CI), 10 testes determinísticos de pareamento/polling, módulo desligado em E2E, teclado e Perfil `:target`, reduced motion e reflow, jornadas persistidas contra o banco descartável, roteiro de aparelho (itens 18–23).
- Aprendizados: (1) servidor `next start` deixado na porta 3000 é reaproveitado pelo Playwright e quebra o login: encerrar sempre; (2) `/visual-test/*` dá 404 em produção; (3) a instalação do Chromium no runner falhou duas vezes (agora com 3 tentativas); (4) um monitor `gh run watch` morre com 503 da API: consultar `gh api` direto.
- **CI final `48595699183`: quatro jobs verdes** (commit `fa7817d`). Axe autenticado: 69 varreduras, 0 violações (portão ligado). Jornadas persistidas: 3/3. Alvos de toque 100% (146/146 a 390 px), sem overflow, CLS máx. 0,054.
- **Não provado:** aparelho físico, leitor de tela, zoom real, teclado virtual, INP/dados de campo, texto exato do alerta de duplicidade, demo pública pesada (PX 06), hex em `globals.css`.
- Próxima ação: GO condicional para PX 06 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 04 · Experiência operacional (branch `launch/product-experience-04`)

- Base `02d760f` (PX 03). Documento: `docs/design/product-experience-04.md`; evidências `docs/evidence/product-experience-04/`. Só interface; sem backend, auth, RLS, consentimento, ChannelService, flags, PR ou merge.
- Entregue: cadastro rápido de visitante (abre direto da Visão geral, 3 campos, confirmação, "cadastrar outro", sem consentimento), Perfil por seção no celular via `:target`/`:has()` (2677 → 844 px), jornadas personalizadas por etapa no celular, feedback na seleção de destinatários, texto operacional 14 px, 9 capturas autenticadas da Central, `tests/px04-auth-flows.spec.ts` no CI.
- **CI `48554277569`: quatro jobs verdes.** Alvos ≥ 44 px 100% (144/144 a 390), sem overflow, axe 0 achados em 16 rotas de fixture/demo.
- **Não provado:** aparelho real, jornadas com dados persistidos, expiração do QR e cancelamento do polling, texto < 14 px restante (164). PX-025 adiado por decisão registrada.
- Próxima ação: GO condicional para PX 05 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 03 · Workspace e Mobile First (branch `launch/product-experience-03`)

- Base `0e04dc6` (PX 02). Documento: `docs/design/product-experience-03.md`; evidências `docs/evidence/product-experience-03/`; roteiro de aparelho `docs/design/mobile-device-test-script.md`. Só frontend; sem PR, merge ou deploy.
- Entregue: barra inferior Início/Pessoas/Cuidado/Mais (Mais abre o menu completo, Connect só com a flag existente), demo com Mais e cabeçalho compacto, Visão geral compacta, Cuidado legado em lista por etapa no celular (mesmos dados e `moveCareJourney`), Perfil com barra de seções fixa, pareamento em folha inferior, proteção de largura em `platform-acessos`, `h2`/região rolável no demo. Testes: `tests/mobile-navigation.spec.ts` (16), testes antigos atualizados de "Abrir navegação" para "Mais", `ci.yml` roda o spec novo e o job tem 30 min.
- **CI `48540541247`: quatro jobs verdes.** Alvos ≥ 44 px em `/area` a 320/390: 100% (mantido); `platform-acessos` sem overflow em 7 larguras; Perfil 2677 px a 390 (−8%).
- **Não provado:** aparelho real/iOS/teclado virtual, pareamento autenticado (conexão já pareada no setup), axe após mudanças, causa exata do overflow de `platform-acessos`. Textos < 14 px subiram (206). Jornadas personalizadas do Cuidado sem composição própria.
- Próxima ação: GO para PX 04 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 02 · Design System (branch `launch/product-experience-02`)

- Base `c8586b2` (PX 01 + AUD-01). Documento: `docs/design/product-experience-02.md`; evidências `docs/evidence/product-experience-02/`. Só camada visual (sem backend, RLS, migrations, auth, flags, consentimento, provedores). Sem PR, merge ou deploy.
- Entregue: `src/app/design-system.css` (tokens semânticos `--k-*`, escala tipográfica, alturas 40/44, foco `#916a27`, borda de controle ≥ 3:1); `ui/tabs.tsx` (`Tabs`, `SectionNav`, adotados na Central, Cuidado e Perfil), `ui/field.tsx`, `ui/feedback.tsx` (`StateMessage`), `Button loading`, `Dialog` que devolve o foco; correções de largura e de alturas que sobrepunham o padrão.
- **CI `48468378836`: quatro jobs verdes.** Mesmo teste e dados, antes (`48461642539`) → depois: alvos ≥ 44 px em `/area` a 390 px **33,3% → 100%** (147/147); campos < 16 px 13/13 → 0/13; textos < 12 px 94 → 10; sem rolagem lateral em `/area`. `design-system.spec.ts` (13) e `ui.test.tsx` (15) novos; `npm run build` local ok.
- **Não atingido / não provado:** texto operacional ≥ 14 px (195/379 ainda abaixo); `globals.css` com 213 hex não migrado; zoom do iOS não testado em aparelho; axe igual ao antes (2 achados do demo); Kanban do Cuidado ainda corta texto; `platform-acessos` com rolagem lateral a 390 px. Vi 9 imagens (pares antes/depois da Central, Perfil, Cuidado, Pessoas, Visão geral).
- Próxima ação: GO para PX 03 (navegação e mobile first) quando o usuário autorizar. Não iniciada.

## 2026-12-09 · Product Experience 01 · Auditoria UX/UI (branch `launch/product-experience-01`)

- Base `79fe28b`. Fase só de diagnóstico: sem redesign, sem mudança funcional. Documentos: `docs/design/product-experience-01-audit.md`, `product-experience-backlog.md` (20 problemas PX-001..020 com severidade, causa e critério), `product-experience-roadmap.md` (AUD-01, PX 02 a 06). Evidências: `docs/evidence/product-experience-01/` (48 imagens, `metrics-lab.json`, `axe.json`).
- **Rodou de verdade:** `next dev` local com dados sintéticos; 147 capturas (21 rotas × 7 larguras), todas 200 e sem erro de console; sonda de overflow/alvos/fontes/contraste; axe-core (instalado fora do repositório) em 15 rotas × 2 larguras (2 achados); jornada do cadastro de visitante e da Central simulada (320/390/1440). Vistas por mim: 9 imagens; as outras só por métrica.
- **Achados principais:** overflow em `/demo/admin` (320-390); aba "Atividade" da Central cortada em ≤ 430; botões 34 px e campos 39 px (alvos < 44 px); campos 14 px (zoom no iOS, não testado); foco não volta ao disparador do diálogo; região rolável sem foco (axe); tokens: 163 hex distintos. Nenhum P0 nas telas inspecionadas.
- **Não feito:** telas autenticadas reais (`/area/*`, `/platform/*`, perfil, editor de jornadas) não rodam sem Supabase local (AUD-01 no CI); desempenho **não medido** (só dev server); sem aparelho real, teclado virtual, leitor de tela ou zoom 200%; Mensagens/Atividade da Central com dados não capturadas; sem alegação de conformidade WCAG.
- Código tocado: só o fixture dev `src/app/visual-test/central/` (404 em produção, API falsa em memória). Workflows não têm deploy; push só em `launch/product-experience-01`.
- **AUD-01 feito:** `tests/product-experience-audit.spec.ts` (só observação, `KOINON_PX_AUDIT=true`) no job `auth-stack-smoke`; run `48457760706`, 4 jobs verdes, artefato `px-audit-authenticated` (14 dias) e cópia em `docs/evidence/product-experience-01/authenticated/`. 77 páginas reais (11 rotas × 7 larguras), todas 200, 0 overflow, 0 erro de console; vi 8 imagens. Novos itens PX-021..025 (abas cortadas repetidas, Cuidado e Perfil no celular). Não coberto: `/platform/*`, desempenho (dev server), aparelho real.
- Próxima ação: decidir o GO para PX 02. Sem merge nem deploy.

## 2026-12-09 · WhatsApp Communication Center 02 (branch `launch/whatsapp-communication-center-02`)

- Base `d02cb22` (Foundation 01B aprovada). Documento: `docs/design/whatsapp-communication-center-02.md`. Tudo simulado/local; sem VPS, Evolution real, migration remota, deploy ou merge.
- Entregue em quatro blocos (commits incrementais): A) migration `20261215120000_whatsapp_communication_center.sql` (Mock persistente, fingerprint HMAC versionado com 409, linha do tempo, política de destinatário sobre `ineligibility`, listagens/resumo, reconciliação com `skip locked`, tarefa Celery beat + CLI); B) blueprint Flask + BFF Next com allowlist/CSRF/no-store; C) UI em `/area/comunicacao/central`; D) testes SQL, pytest com PostgreSQL, Vitest e Playwright de 18 passos, ligados ao CI.
- Flags novas (todas desligadas): `KOINON_WHATSAPP_CENTER_UI_ENABLED`, `KOINON_WHATSAPP_SIMULATION_ENABLED` (ignorada fora de dev/test), `KOINON_WHATSAPP_IDEMPOTENCY_SECRET` (+ `_PREVIOUS`).
- **CI `48451116263` em `64a19c4` (quatro jobs verdes):** `supabase/tests/whatsapp_communication_center.sql` passou; `test_whatsapp_channels_integration.py` + `test_whatsapp_center_integration.py` = 36 passaram, 0 skips (o passo falha com skip); Playwright `communication-center.spec.ts` = 1 passou (jornada de 18 passos, 409 de idempotência, destinatário sem consentimento, CSRF e negação ao gestor B); Playwright anterior (15) e Firebase (14) seguiram verdes. Local: pytest backend completo, ruff e mypy limpos; Vitest novo (BFF, cliente, domínio, shell) e typecheck/lint limpos.
- **Não provado:** nenhuma revisão visual manual (as capturas `whatsapp-center-*.png` só existem no artefato do CI e não foram inspecionadas); polling/cancelamento do diálogo de pareamento só é exercido pelo E2E feliz (sem jsdom para teste de componente); módulo desligado/indisponível coberto em pytest e Vitest, não em E2E.
- Próxima ação: revisão independente (Codex) e decisão de GO; Fase 03 não iniciada.

## 2026-12-09 · WhatsApp Foundation 01B (branch `launch/whatsapp-foundation-01b`)

- Base `60757fd`. Detalhes, tabela de problemas e plano da Fase 02: `docs/design/whatsapp-foundation-01b.md`.
- Corrigido: operações de canal agora respeitam o provedor ativo (e simulado x real) em todas as ações; canal `failed` não trava mais a criação de outro; conflito de criação vira erro de domínio (só SQLSTATE); mensagens presas em `processing` viram `delivery_unknown` por `reconcile_stuck` (sem reenvio); organização suspensa não lê canal; `disconnect` idempotente; `{error:true}` com HTTP 200, QR não pronto e recibos de mensagens recebidas tratados na Evolution; create com timeout de 30 s.
- Evolution 2.3.8 conferida no código-fonte (`integration` minúsculo é o campo lido; formatos de connect, estado, logout, sendText e webhook). Fixtures derivadas em `backend/tests/fixtures/evolution_2_3_8` (não capturadas). Continua **sem homologação real**; ver lista de não confirmados no doc.
- **CI `48443508076` (quatro jobs verdes):** `test_whatsapp_channels_integration.py` rodou contra PostgreSQL descartável como login de menor privilégio, 16 passaram, 0 skips (o passo falha se houver skip ou DSN ausente); inclui corridas (8 criações -> 1 canal; 8 envios com a mesma chave -> 1 mensagem; 8 eventos iguais -> 1 aplicado). Local: pytest backend 204 passaram e 23 skips de banco, ruff e mypy limpos.
- Riscos maiores não tratados: chave de idempotência reutilizada com outro conteúdo, instâncias órfãs na Evolution, mock em memória por processo, chave global da Evolution alcança todas as instâncias, `reconcile_stuck` sem agendador.
- Próxima ação: revisão independente (Codex) e decisão de GO para a Fase 02 (Central de Comunicação), que não foi iniciada. Sem merge, deploy ou migration remota.

## 2026-12-09 · WhatsApp Foundation 01 (branch `claude/salmo23-whatsapp-foundation-01`)

- Base `1e6497c` (`launch/salmo23-mvp`); `supabase/.temp/` preservada e fora dos commits. Documento completo: `docs/design/whatsapp-foundation-01.md`.
- Entregue: contrato de provedores (`backend/app/domain/whatsapp_provider.py`), provedor Mock (só dev/test), adaptador Evolution 2.3.8 com transporte injetável, `ChannelService` autorizado (`application/whatsapp_channels.py`), store Postgres, migration `20261214120000_whatsapp_provider_foundation.sql` (RLS, funções do gateway) e `supabase/tests/whatsapp_channels.sql` (ligado ao CI). Flags novas `KOINON_WHATSAPP_CONNECTIONS_*`, `KOINON_WHATSAPP_MOCK_ENABLED`, `KOINON_EVOLUTION_*`, todas desligadas.
- Integração Meta Cloud preservada sem alteração; adaptação ao contrato fica para depois.
- Testes que rodaram (venv 3.14 temporário): pytest backend completo, incluindo 69 novos (contrato, mock, Evolution com transporte simulado, isolamento entre duas organizações, idempotência, dedup, eventos fora de ordem); ruff e mypy limpos; `git diff --check` limpo.
- **CI (branch `launch/whatsapp-foundation-01`, run 48440128789):** `quality`, `isolated-sql`, `auth-stack-smoke` e `infrastructure` passaram; a migration aplicou e `supabase/tests/whatsapp_channels.sql` passou (isolamento entre tenants, grants, idempotência, dedup, ordem, organização suspensa). Antes disso, dois ajustes só no teste SQL (provedor livre no caso de unicidade; leitura de tabela como dono) e uma falha de infraestrutura do runner (registry 'Rate exceeded'), repetida.
- **Não rodou:** Vitest/Playwright (nenhuma mudança de frontend) e `PostgresChannelStore` por Python contra um banco (as funções SQL foram provadas só pelo teste SQL). Nada foi homologado com Evolution real.
- Pendências: respostas de `connect`/`connectionState`, corpos dos webhooks e o campo `integration` da Evolution não verificados no código-fonte; sem rota de webhook, tarefa Celery, ligação em `create_app` nem `RecipientPolicy` real (consentimento); `Exited (1)` do laboratório não investigado.
- Próxima ação: revisão independente pelo Codex; depois a Fase 02 (Central de Comunicação). Não iniciada.

## 2026-12-09 · Hotfix P0 · Permissões da imagem Docker comercial

- **Sintoma (VPS):** com a imagem `5384aad0cb1e` o backend caiu com `PermissionError: [Errno 13] ... '/app/app/infrastructure/auth.py'`; o rollback automático restaurou `aa14f3e` (seis serviços saudáveis). Diagnóstico na imagem: usuário `uid=100(koinon)`, `/app/app/infrastructure` `drwxrwxr-x root root`, `auth.py` `-rw------- root root`.
- **Causa:** o checkout feito na VPS sob `umask 077` gerou arquivos 600; `COPY` preserva o modo e a imagem ficou ilegível para o usuário `koinon`. A homologação anterior rodou com o UID do operador, o que mascarou o problema. Além disso `adduser --home /app` deixava `/app` pertencente a `koinon` (código substituível pelo usuário da aplicação).
- **Correção:** `backend/Dockerfile`: `--no-create-home` (o `/app` é criado pelo `WORKDIR`, do root); depois dos `COPY`, `chown -R root:root /app`, `chmod 755 /app`, `chmod -R u=rwX,go=rX` (diretórios 755, arquivos 644, executáveis 755, sem escrita de grupo/outros), verificação que falha o build se algum modo fugir disso, e, já como `USER koinon`, checagem de leitura de `wsgi.py`, `app/` e `rulebook/`. `USER koinon` mantido; sem chmod 777, sem root, segredos não tocados (ficam em `$CONFIG_DIR`, fora da imagem, e `.dockerignore` segue excluindo `.env*` e chaves). `Dockerfile` (frontend): o estágio `builder` normaliza `.next/standalone`, `.next/static` e `public` (`u=rwX,go=rX`) antes do `COPY --chown=node:node`; o frontend já funcionava porque o dono é `node`, mas agora o modo não depende do umask. `scripts/deploy/update.sh`: checkout (e rollback) por `checkout_revision`, subshell com `umask 022`, só no git; segredos continuam com `chmod 600` explícito.
- **Teste de regressão:** `scripts/deploy/tests/test-image-permissions.sh [backend|frontend|all]` monta o contexto com arquivos 600/diretórios 700 (efeito do umask 077), constrói as imagens, roda como usuário padrão (sem `--user`), valida UID != 0, leitura/travessia do código, dono root e não gravável, `import app`, `create_app`, `wsgi`, Gunicorn com `/health/live` e `/api/v1/status`, e a regra do `update.sh`. Ligado ao job `infrastructure` do CI.
- **Verificação:** esta máquina (Windows) não tem Docker/WSL, então a construção da imagem e o teste novo **não rodaram localmente**; a evidência é o CI: o commit `cb46246` passou nos quatro jobs (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`), incluindo o teste novo (build backend e frontend sob contexto 600/700, execução como usuário padrão, Gunicorn e health checks). O primeiro push (`10651b6`) falhou só por um flag inválido no script (`--no-deps` em `docker run`); o build do backend com o guard já tinha passado. **Correção posterior (`d69e49b`):** o `docker run` das assertions Python (heredoc) não tinha `-i`, então o stdin não chegava ao `python -I -` e o bloco saía com sucesso sem executar nada (o `cb46246` passou em vazio nessa parte). Com `-i` o CI mostra `imports ok as uid 100` e os quatro jobs passaram. Só o primeiro `docker run` usa heredoc; o do frontend usa `sh -c`. Não foi feita a prova negativa (rodar o teste contra o Dockerfile antigo). Localmente: `bash -n`, `test-docker-cli.sh` ok, `git diff --check` limpo. `test-whatsapp-deploy.sh` falha aqui só porque o NTFS não aplica `chmod 600` (preexistente, não relacionado).
- Não feito por instrução: merge, deploy, migrations, qualquer ação na VPS ou serviços remotos. Reimplantar a VPS exige o commit desta correção; para o checkout já restritivo na VPS o Dockerfile corrige sozinho (não precisa de `chmod` manual).

## 2026-12-09 · AUTH-01C.2 · Hotfix do validador Firebase (X.509)

- **Causa raiz (confirmada na homologação real, mesmo token):** o endpoint de certificados do Google devolve X.509; `FirebaseIdTokenValidator` passava o PEM do certificado ao PyJWT, que lançava `InvalidKeyError` (virava `AuthenticationError` e HTTP 401 antes da verificação do e-mail). Os testes antigos usavam chave pública RSA em PEM e não detectavam. Com a chave extraída do certificado o mesmo token passou.
- **Correção** (`backend/app/infrastructure/auth.py`): `_rsa_public_key` extrai a chave RSA (>= 2048 bits) do certificado (aceita também PEM de chave pública); o cache guarda chaves já extraídas, com a mesma janela de 1 h e recarga por `kid` desconhecido (rotação). Entrada ilegível é descartada; conjunto sem chave utilizável é recusado. RS256, issuer, audience, exp, iat, sub, auth_time e role inalterados; mensagens de erro não incluem token nem PEM.
- **TDD:** teste vermelho com certificado X.509 sintético (falhou com `InvalidKeyError`), depois verde. Novos testes: certificado válido (`validate` e `validate_for_provisioning`), claims inválidas com controle positivo, assinatura de outra chave, `kid` desconhecido, certificado malformado (sem vazar), rotação com chave aposentada. Evidência: `docs/evidence/auth-01c2/`.
- Local: pytest completo ok, ruff e mypy ok, Vitest 153/153 com `KOINON_TEST_PYTHON` (venv 3.12 temporário), typecheck ok. Sem mudança de migration, VPS, Firebase/Supabase remoto ou flag.
- Retomar a homologação real exige reimplantar a VPS com o commit desta correção.

## 2026-12-09 · Sprint comercial Salmo23 (branch `launch/salmo23-mvp`)

- Base: `178ff6f` contém `aa14f3e` (implantado na VPS). Branch criada a partir dele; sem merge na main, sem migration, sem VPS, sem Supabase/Firebase remoto, sem flag ligada.
- **Identidade:** Salmo23 é o nome visível; Koinon segue como nome técnico (pacotes, chaves, variáveis, testes técnicos). Ponto único: `src/lib/brand.ts` (nome, slogan, módulos) e `src/components/brand.tsx` + `public/brand-*.svg` (wordmark **provisório**, trocar quando chegarem os arquivos oficiais; nenhuma logomarca definitiva foi inventada). Módulos: "Cuidado Pastoral", "Salmo23 Conexão", "Salmo23 Fluxo". Metadados com template de título e Open Graph. Faltam ícone Apple, imagem OG e manifest (dependem dos arquivos oficiais).
- **Login/onboarding:** layout dividido (painel de marca + formulário), Google primeiro quando configurado, abas Entrar/Criar conta, recuperação de senha, texto de acesso pendente com três passos. Só UI: fluxos, flags e autorização intactos; o formulário do piloto mantém rótulos "E-mail", "Senha" e "Entrar com segurança". Os provedores Firebase não foram vistos na tela (flag desligada localmente); só tipos/lint.
- **Workspace:** tipografia sans moderna (pilha de sistema, sem fonte externa) em `.area-shell`/`.platform-shell`, títulos compactos, grupos da sidebar mais respiráveis, acento verde em Cuidado Pastoral (antes roxo), números sem serifa. Sidebar recolhível, ícones lucide e navegação mobile inferior já existiam.
- Testes ajustados só pelo nome renomeado: `tests/flow.spec.ts` ("Cuidado Pastoral"), `tests/product-evolution-shell.spec.ts` ("Administração Salmo23", "Bem-vindo ao Salmo23"). Nenhuma asserção removida.
- Local: typecheck, lint e build ok; Vitest 152/153 (a falha é `connect-ai.integration` sem `KOINON_TEST_PYTHON`, anterior a esta sprint); Playwright completo 35 passaram, 15 pulados (autenticados, sem Docker) e 4 falhas de instabilidade sob carga (`flow`, `flow` mobile, `journey-builder` teclado, `dashboard` estados) que passam 9/9 em repetição. As suítes regravam capturas antigas em `docs/evidence`; foram restauradas. Capturas desta sprint: `docs/evidence/commercial-launch/`.
- Não feito: polimento mais profundo de Pessoas e dos formulários de Comunicação/Conexão (só tipografia/cartões), modais centralizados, estados de carregamento além do esqueleto existente. CI do `a60afb7`: `auth-stack-smoke` falhou na suíte Firebase simulada (mobile, vínculo de conta): o ícone do Google alargou a linha de botões e ultrapassou a tela. Corrigido com quebra de linha (`workspace.css`); suíte Firebase 14/14 local. Regra: botões de provedor em `.dialog-actions` devem quebrar linha. **CI do `5b66a1b`: os quatro jobs passaram** (`quality`, `auth-stack-smoke`, `isolated-sql`, `infrastructure`). GO para homologação assistida na branch `launch/salmo23-mvp`, com as limitações acima.

## 2026-12-09 · Skill `playwright-cli`

- `@playwright/cli` 0.1.25 integrado ao processo: depois de cada implementação visual, inspeção no navegador (fluxos, capturas, responsividade, teclado, console, estados de carga e erro, persistência após recarregar). Protocolo, ambientes e proibições em `docs/ai/SKILLS-INDEX.md` (seção "Validação no navegador"); procedência em `docs/agent-skills/README.md`; resumo em `AGENTS.md` e em `koinon-quality-assurance`.
- A instalação tinha criado `.claude/skills/playwright-cli/` direto. Movida para a fonte canônica `.agents/skills/playwright-cli/` (sem `allowed-tools`, com os limites do Koinon no topo) e o adapter foi gerado por `node scripts/sync-claude-skills.mjs` (20 adapters, `--check` ok). Config do projeto: `.playwright/cli.config.json` (canal `msedge`); saídas em `.playwright-cli/`, já ignorada pelo git.
- Regras: local com dados sintéticos primeiro; VPS por `https://localhost:8443` só com autorização específica por sessão e somente leitura; nunca o perfil pessoal, `attach --extension/--cdp`, `state-save` ou `cookie-*` com sessões reais; sem credenciais em respostas; sem ações destrutivas. Complementa os testes Playwright e o CI, não os substitui; nenhum teste foi alterado.
- Verificado nesta etapa contra `/visual-test/cuidado` local: `open`, `find`, `resize`, `press`, `eval`, `console`, `screenshot`, `reload`, `route`/`unroute` e `set-reduced-motion` funcionam. Cuidado: `screenshot --filename=` sem pasta grava na raiz do repositório; usar `.playwright-cli/`.
- Nenhuma mudança na aplicação, nenhum acesso à VPS, nenhum push.

## 2026-12-09 · Cuidado pastoral unificado

- Problema: o painel contava só o legado (`definition_version_id is null`), então "Em acompanhamento" ficava em zero com jornada personalizada. Agora há um cabeçalho único, indicadores e abas **Acompanhamentos**, **Tarefas** e **Histórico**. Sem migration, sem RPC novo, sem disparo.
- Indicadores (`src/domain/care-overview.ts`): **Pessoas em acompanhamento** = pessoas únicas (personalizadas abertas ∪ legadas não integradas; quem está nas duas conta uma vez, com detalhe "X personalizadas · Y legado · Z nos dois"); **Novos visitantes** = pessoas dos últimos 30 dias; **Tarefas pendentes/atrasadas** = tarefas, por contagem exata no banco. Consulta indisponível mostra "—"; truncada (500 abertas) mostra "pelo menos N". A taxa de integração existe só na visão legada; concluir jornada personalizada nunca é integração.
- Acompanhamentos: jornadas personalizadas é a visão padrão; "Acompanhamento legado" é seletável (padrão quando só há legado). Equipe sem permissão de gerir pessoas vê só o legado.
- Tarefas: criar, concluir e cancelar, com vínculo opcional a jornada legada **ou** personalizada (a RPC `save_care_task` já aceitava). Limitação: a tarefa liga à jornada, não à etapa; a tela não edita tarefa já criada. Lista traz até 300 (aviso se truncar).
- Histórico: jornadas personalizadas encerradas (até 100) e tarefas concluídas/canceladas.
- Removidos (decisão de desenho, a confirmar): contagem "Visitas registradas", filtro de período, resumo de etapas e indicador "Contatos pendentes"; janela de visitantes fixa em 30 dias.
- Limites: pendentes até 300 e encerradas até 100 (listas separadas, para tarefa antiga não esconder pendente); pessoas e jornadas legadas usam contagem exata para marcar "pelo menos N" quando o PostgREST corta linhas. Quem não gerencia pessoas vê só o legado, sem mensagem de indisponibilidade.
- Evoluções futuras (não bloqueiam a homologação): reintroduzir, se o produto quiser, "Visitas registradas", filtro de período, resumo de etapas legado e "Contatos pendentes" (removidos nesta tela por decisão de desenho); e os menores adiados abaixo.
- Revisão independente feita; achados Importantes corrigidos com teste. Menores adiados: truncamento falso quando há exatamente 500 abertas; histórico de tarefas sem data nem aviso próprio; consultas de jornadas personalizadas ainda rodam para quem não gerencia (RLS filtra).
- Arquivos: `care-workspace.tsx`, `care-tasks.tsx`, `care-legacy-board.tsx`, `care-types.ts` (o antigo `care-panel.tsx` saiu), carga em `src/app/area/[module]/page.tsx`, fixture `src/app/visual-test/cuidado`, spec `tests/care-unified.spec.ts`. Desenho e plano: `docs/superpowers/specs|plans/2026-12-09-care-unification*.md`. Capturas: `docs/evidence/care-unification/`.
- CI do `10ef9d2` (run 48230095762): `quality`, `infrastructure` e `isolated-sql` ok; `auth-stack-smoke` falhou em "Jornadas: modelo, publicação, entrada…" por timeout em `selectOption`. Causa real, não do teste: numa organização só com legado e jornada recém-publicada, a tela abria no legado e escondia o formulário de inserir na jornada personalizada. Regra corrigida: abre em personalizadas quando há pessoa em jornada personalizada **ou** jornada publicada (ou nada em legado); abre no legado só quando há legado e nenhuma jornada publicada.
- Teste autenticado legado (`phase03b3-auth.spec.ts`, "o responsável é escolhido pelo nome"): só ganhou o passo explícito de clicar "Acompanhamento legado"; nenhuma asserção foi removida ou afrouxada. O quadro mantém o nome acessível iniciado em "Kanban de integração".
- CI do `15f375f` (run 48298498925): `quality`, `isolated-sql` e `infrastructure` ok; `auth-stack-smoke` 9 passaram e 1 falhou ("o responsável é escolhido pelo nome"): após `page.reload()` a tela voltava à visão padrão e o quadro legado sumia. Correção de produto: aba e visão ficam na URL (`?aba=`, `?visao=legado|personalizada`, via `history.replaceState`), então recarregar ou compartilhar o link mantém o lugar. O teste não foi alterado além do clique já registrado.
- CI do `9b9742f` (run 48300354765): mesmos três jobs ok e o mesmo teste falhou (9 passaram, 1 falhou; os testes autenticados novos, que vêm depois na ordem serial, não chegaram a rodar). Causa: `replaceState(window.history.state, …)` faz o Next tratar a chamada como interna e não atualizar a URL canônica; o refresh de uma Server Action reescrevia a URL antiga. O spec sintético não pegava porque recarregava antes do refresh terminar. Correção: `replaceState(null, …)` (padrão da documentação do Next); teste sintético reproduz o refresh e esperava falhar antes (URL voltava a `aba=tarefas`). Pinos novos: a URL mantém `org` e demais parâmetros; pedido `visao=personalizada` por quem não gerencia não abre jornadas personalizadas.
- **CI do `b760d3a` (run 48302888773): os quatro jobs passaram** (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`). `phase03b3-auth.spec.ts`: 15 passaram, 0 pulados, 0 falhas, incluindo os três testes autenticados novos (indicadores sem duplicidade, tarefa vinculada a jornada personalizada com conferência via REST, permissões e isolamento Alfa/Beta pela tela e pela API); suíte Firebase simulada: 14 passaram. Nenhum teste existente foi enfraquecido.
- Novos testes autenticados no mesmo arquivo (rodam só no CI; sem Docker local): indicadores sem duplicidade (total = personalizadas + legado − nos dois, com pessoa nos dois), visões e abas; tarefa vinculada a jornada personalizada (conferida via REST), concluída e cancelada; permissões do colaborador; isolamento Alfa/Beta pela tela e por REST/RPC (leitura entre organizações vazia, tarefa com jornada de outra pessoa recusada). Não cobertos de forma autenticada: organização sem nenhuma jornada (coberto no spec sintético).
- Lição: rótulos `.sr-only` (absolute) dentro de contêiner com rolagem vazavam largura para a página; o quadro legado agora é `position: relative`.

## 2026-12-09 · Quadro de jornadas no Cuidado

- Jornadas personalizadas em lista e quadro por versão publicada; colunas são as etapas da versão, com contagem e filtros de responsável, situação e prazo. Transição só por `complete_care_journey_step`; recusa atualiza a tela. Quadro legado inalterado. Sem migration e sem RPC novo.
- A nota "mensagem permitida" das etapas virou anotação, sem sentido de autorização. O editor de jornadas ainda usa "Permitir mensagens", com explicação ao lado.
- Limites: consulta traz até 500 abertas e 100 encerradas (a tela avisa); versão atual de jornada arquivada aparece como "(anterior)".
- Plano e reatribuição (separada): `docs/superpowers/plans/2026-12-09-care-journey-board.md`. Capturas: `docs/evidence/care-journey-board/`.
- Fase 0, auditoria e nome (Salmo23 comercial, Koinon técnico) seguem como antes.

## 2026-12-09 · Skill `frontend-design`

Registrada em `docs/ai/SKILLS-INDEX.md` (finalidade, limites e ordem com Superpowers e Impeccable). Só documentação. Escopo de produto inalterado.

## Agente anterior

Claude Code (Sonnet 5.5), WhatsApp Foundation 01B.

## Commit de referência

Branch `launch/whatsapp-foundation-01b` (base `60757fd`), publicada só para o CI. Sem merge.

## Testes (2026-12-09, Cuidado unificado)

- Local: Vitest completo 152/152 com `KOINON_TEST_PYTHON` (venv 3.12 temporário com `backend/requirements.txt`); antes, sem a variável, `connect-ai.integration` falhava por falta do Flask sintético; typecheck, lint e build ok; Playwright `care-unified` 15/15. Instável, registrado à parte: `flow.spec.ts` "visitante, cuidado, presença, conversão e restauração" (demo) falhou uma vez na suíte completa e passou em 12/12 execuções repetidas; já havia oscilado antes e não toca o Cuidado real. CI e fluxo autenticado com Docker não rodaram.

## Testes anteriores (2026-12-09)

- CI: https://github.com/FelipeAlves4/koinon/actions/runs/48221146180 · quatro jobs com sucesso; fluxo autenticado sintético 12/12 e Firebase simulado 14/14.
- Local: Vitest 119/119; Pytest 114 passaram e 7 pulados; ruff, mypy, typecheck, lint e build ok.
- Playwright local: 20 passaram, 12 autenticados pulados (sem Docker) e 1 falha em `flow.spec.ts` (demo, "visitante, cuidado, presença…") que passou na repetição. Já tinha oscilado antes; vale estabilizar.
- Larguras 320, 375, 768, 1280 e 1920 px sem rolagem de página. Teclado coberto na troca de visão e nas ações; sem leitor de tela nem aparelho real.
- `KOINON_TEST_PYTHON`: venv temporário 3.12 com `backend/requirements.txt`. As suítes Playwright regravam capturas em `docs/`; restaurar o que não for da tarefa.

## Hospedado (informado pelo usuário)

VPS em `ca77c65`. O Supabase remoto tem as 25 migrations, incluindo `20261213120000_care_journey_step_options.sql` (aplicada; informado pelo usuário, não verificado por agentes). O Cuidado unificado não exige migration nova.

## Pendências

- Operador: `IMPECCABLE_BIN` em `.claude/settings.local.json` (os hooks de sessão ainda executam o binário).
- Reatribuição em jornada personalizada: revisar autorização antes de implementar.
- Número de teste da Meta, revisão LGPD. AUTH-01C.2 corrigido (ver acima); falta repetir a homologação real na VPS.

## Próxima ação

**GO para homologação na VPS (decisão do operador)** com o código validado em `b760d3a` (os commits seguintes são só documentação). Não há migration a aplicar: o remoto já tem as 25. Publicar a aplicação com as flags como estão e conferir na tela: "Pessoas em acompanhamento" soma pessoas únicas, abas e visões, tarefa vinculada a jornada personalizada, e `?aba=`/`?visao=` preservando `org`. Reversão: voltar a aplicação para `ca77c65`; nada a desfazer no banco.

## Bloqueios

Número de teste, credenciais da Meta e homologação Firebase dependem do operador.
