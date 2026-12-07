# Auditoria do produto Koinon

**Base de código:** commit `5c90795dc1117705f33df4bb04ea6637ac061f8e`
**Branch de análise:** `codex/koinon-product-evolution`
**Escopo:** leitura estática do repositório, arquitetura e rotas; leitura das capturas locais já alteradas; sem execução de testes nesta auditoria.
**Estado dos dados:** não há clientes reais; a demonstração documenta dados sintéticos e há fluxos iniciais de produção no Supabase. Não se deve confundir registros de teste com usuários ou organizações clientes.

## Resumo executivo

O Koinon contém dois planos de produto coexistentes. A demonstração local é um protótipo amplo e coerente para apresentar jornadas e tarefas, persistido no LocalStorage. Em paralelo, há uma primeira superfície de produção com login Supabase, memberships, isolamento via políticas/RPCs, gestão de pessoas e cuidado, mensagens preparadas, automações sem envio real, Connect e administração SaaS. A diferença é relevante: muitas páginas da demonstração aparecem implementadas, mas não são funções de produção nem autorização real.

O próximo passo de produto não deve ser acrescentar módulos em largura. Deve tornar confiável e demonstrável o percurso longitudinal **entrada de visitante → consentimento e cadastro mínimo → responsável e próxima ação → acompanhamento → vínculo/grupo → leitura do resultado**, apoiado por segurança multi-tenant, qualidade de dados, onboarding e estados observáveis. A implementação atual cobre partes desse percurso em dois modelos de dados distintos.

## Escala de evidência

- **Produção inicial:** consulta ou mutação pela sessão autenticada e pela camada Supabase/RPC do ambiente operacional; ainda depende do schema e da implantação correspondente.
- **Demonstração:** operação no `DemoProvider`/`LocalDemoRepository`, com seed fictício e persistência no navegador; não comprova operação remota.
- **Parcial/preparado:** existem UI, contratos, tabelas, serviços ou indicadores, mas há limites, feature flags, dependência pendente ou ausência de execução real.
- **Ausente na superfície examinada:** não há fluxo visível/ligado nesta revisão. Isso não afirma que nenhum artefato isolado exista.

## Rotas e superfícies

| Rota | Superfície e comportamento observado | Evidência |
|---|---|---|
| `/` | Landing de produto com CTA para demonstração | `src/app/page.tsx`, captura `docs/screenshots/landing-mobile.png` |
| `/login` | Formulário de autenticação por senha Supabase; mensagens por query param | `src/app/login/page.tsx`, `actions.ts`, `lib/supabase/server.ts` |
| `/area` | Dashboard operacional por membership e organização selecionada; métricas e vazios | `src/app/area/page.tsx`, `lib/area-data.ts` |
| `/area/[module]` | Rota genérica para visão geral, People, Care, Flow, Communication, Agenda, Reports e Settings; alguns módulos exibem indisponibilidade ou resumo limitado | `src/app/area/[module]/page.tsx`, `components/area-shell.tsx` |
| `/area/pessoas/[id]` | Perfil operacional e ações de pessoa/cuidado, sujeito ao caminho autenticado | `src/app/area/pessoas/[id]/page.tsx`, `people/actions.ts`, `cuidado/actions.ts` |
| `/area/comunicacao` | Lista e manutenção de templates; sem evidência de envio real | `src/app/area/comunicacao/page.tsx`, `message-templates-panel.tsx` |
| `/area/conectividade` | Interface Connect/IA controlada por `KOINON_AI_CONNECT_ENABLED`; canais e vinculação WhatsApp existem em código, mas não presumidos ativos | `src/app/area/conectividade/page.tsx`, actions e `lib/whatsapp-cloud.ts` |
| `/demo/[area]/[[...section]]` | Demonstração com navegação por perfis e módulos e armazenamento local | `src/app/demo/...`, `demo-provider.tsx`, `demo-repository.ts`, `domain/seed.ts` |
| `/platform` | Dashboard administrativo SaaS e registros/telemetria | `src/app/platform/page.tsx`, `platform-console.tsx` |
| `/platform/igrejas`, `/nova`, `/[id]` | Listagem, cadastro, estado, congregações e trilha administrativa de organizações | `src/app/platform/igrejas/**`, `platform/actions.ts` |
| `/platform/acessos` | Atribuição/revogação de membership por ID de usuário existente | `src/app/platform/acessos/page.tsx`, `platform/actions.ts` |
| `/platform/planos` | Catálogo placeholder sem preços/cobrança | `src/app/platform/planos/page.tsx` |
| `/platform/intelligence` | Consulta de telemetria de uso de IA para administradores; estimativas explicitamente não são cobrança | `src/app/platform/intelligence/page.tsx`, `intelligence-charts.tsx` |
| `/api/v1/status` | BFF consulta backend e sanitiza falha em 503, `no-store` e request ID | `src/app/api/v1/status/route.ts`, `lib/backend-api.ts` |
| `/api/v1/connect/.../visitors/month` | Proxy/BFF de métricas de visitantes com sessão e autorização | rota em `src/app/api/v1/connect/**`, `backend/app/presentation/connect.py` |
| `/api/webhooks/whatsapp`, `/api/internal/whatsapp-worker` | Webhook e endpoint interno com verificações de segurança no código; canal não deve ser considerado ativado | rotas sob `src/app/api/**`, `lib/whatsapp-security.ts` |

O shell operacional (`area-shell.tsx`) atualmente expõe como indisponíveis na navegação Agenda, Relatórios e Configurações. Famílias, Connect, escalas, discipulado, eventos/check-in e financeiro não aparecem como módulos operacionais completos nesse shell.

## Módulos pedidos

| Domínio | Situação | O que existe e limite observado |
|---|---|---|
| Dashboard | Parcial em produção; completo em demo | Produção consulta métricas/atividade de memberships autorizadas; sem indicadores de agenda ou análise longitudinal completos. Demo traz cards, distribuição, frequência e eventos a partir de seed local. |
| Pessoas | Inicial em produção; rico em demo | Produção tem lista/perfil, criação/edição, arquivamento e consentimentos via RPC. Família/household, deduplicação, importação e visão de relacionamentos não estão completos. Demo possui filtros, perfil e operações locais. |
| Famílias | Parcial/dado preparado | `family_groups` e referências aparecem em migrations; não há fluxo completo de gestão familiar/self-service ou validação funcional de domicílio. |
| Cuidado pastoral | Inicial em produção; demonstrativo amplo | RPCs para jornadas, tarefas, mudança de etapa e visita; notas sensíveis exigem minimização e controles. Demo simula Kanban, histórico, responsáveis, visitas e contatos. |
| Visitantes | Parcial/espalhado | Tratados como estado de pessoa; cadastro e conversão na demo, consultas e métricas na produção. Não foi identificado funil único de recepção, atribuição, consentimento e desfecho com indicadores verificáveis. |
| Connect | Parcial | BFF/backend de visitantes e conversa/IA com autorização; componente Connect controla ativação por flag. Gemini real e WhatsApp não estão habilitados por premissa. |
| Automações | Parcial, sem efeito real de mensagem | CRUD/ativação/duplicação e simulação de mensagens por RPC; status “simulado” não equivale a entrega. Requer job scheduling/filas observáveis antes de promessa de envio. |
| Comunicação | Preparação de modelos | CRUD de modelos e preferências/consentimento; não comprova disparo, entrega, bounce, opt-out ponta a ponta ou integração de provedor. |
| Agenda | Demonstrativa | Eventos no seed e nos indicadores demo. Rota de produção aparece como em breve; conflito de recursos, recorrência e notificações ausentes na experiência operacional. |
| Grupos e células | Demonstrativo/preparação de esquema | Grupos no seed e navegação demo; não há fluxo de liderança, membros, encontros, presença e permissão operacional completo. |
| Ministérios | Demonstrativo | Seed e associações de pessoa; administração e escalas de produção não identificadas na navegação/rotas. |
| Voluntários e escalas | Ausente/planejado | Não há módulo de escalas funcional na superfície de produção; dependência de agenda, disponibilidade, convites e política de substituição. |
| Discipulado | Parcial conceitual | Jornadas de cuidado podem cobrir algumas próximas ações; currículo, encontros, objetivos e progressão de discipulado não são um agregado de produto separado. |
| Eventos e check-in | Demonstrativo/parcial de dados | Seed inclui eventos, inscrições e frequência. Não há fluxo operacional completo de criação pública, check-in em dispositivo, segurança infantil ou reconciliação de presença. |
| Financeiro | Ausente | Planos comerciais são placeholders e não existe livro-caixa, contabilidade, doações ou reconciliação. Evitar entrar neste domínio antes de análise contábil, LGPD, segregação e parceiro de pagamentos. |
| Relatórios | Parcial | Telemetria administrativa de IA e métricas operacionais pontuais; relatório geral/exports governados não estão disponíveis em produção. CSV é usado na demo. |
| Administração da plataforma | Inicial | Organizações, status, memberships, auditoria e catálogo não comercial; precisa de processos de suporte e limites claros de superadmin. |
| Onboarding | Ausente como jornada guiada | Landing/login e cadastro de organização existem; não há importação validada, checklist por papel, configuração inicial de igreja/unidade e confirmação de primeiro valor. |
| Configurações/permissões | Parcial | Papéis `gestor`, `lider`, `colaborador` e RLS/RPCs são a base; shell tem Configurações indisponível. O UI e granularidade não foram verificados contra uma matriz completa por entidade/ação/campo. |

## Fluxos principais observados

1. **Conhecer a solução:** landing → demonstração. A demonstração sinaliza dados fictícios; é apropriada para exploração, mas não converte automaticamente em uma organização funcional.
2. **Acesso operacional:** login Supabase → memberships ativos → escolha de organização autorizada → dashboard. Se faltar vínculo, estado pendente; isso é uma fronteira correta a preservar.
3. **Cuidado:** abrir pessoa → registrar/atualizar pessoa ou consentimento → criar jornada/tarefa/visita → ver painel de cuidado. No demo, as mutações locais não são sincronizadas com produção.
4. **Comunicação/automação:** criar template → configurar regra → simular mensagens. A evidência de código declara que não há envio real.
5. **Administração SaaS:** administrador de plataforma → criar organização pendente → atribuir membership de usuário pré-existente → ativar/gerir congregações. Convite por e-mail é preparado, mas não enviado.
6. **Connect:** UI → BFF → Flask com sessão/JWT e escopo. IA real e canais externos têm feature gates e não devem ser assumidos disponíveis.

## UX, design e acessibilidade — leitura estática

- A identidade atual combina verde escuro/esmeralda, ouro, fundo quente e títulos serifados; a captura demonstra personalidade e diferenciação sem perder leitura. O token semântico, os padrões e status de aprovação estão definidos em `DESIGN.md`, `UX-CONTRACT.md` e `docs/design/*`.
- A demo usa sidebar desktop extensa, banner explícito de demonstração, métricas e listas. A captura desktop 1280×720 é parcial do dashboard e a mobile 390×844 mostra a landing e uma prévia. Como as duas imagens já estavam modificadas localmente, elas são evidência ilustrativa sem baseline limpa nem confirmação de estado/commit.
- `AreaShell` implementa sidebar desktop e navegação mobile horizontal; links “Em breve” aparecem como texto não interativo. A captura não cobre a experiência autenticada mobile, tabelas, diálogos, teclado ou leitor de tela.
- Acessibilidade: há HTML semântico, nomes e estados em vários componentes e dependência de Radix Dialog. Pontos a provar: foco e restauração em modais próprios, operação completa por teclado, contraste em tokens/status/charts, anúncios de sucesso/erro, toque e zoom 200%, rotas sem excesso de scroll. Inspeção estática não certifica WCAG 2.2 AA.
- Empty/error/loading existe em algumas rotas (`error.tsx`, `loading.tsx` em Intelligence e `EmptyState`), porém o padrão não é uniforme; resultados de Supabase às vezes viram “indisponível” sem diagnóstico de próximo passo nem diferenciar falta de migration de falha temporária.
- Formulários variam: alguns usam Zod + erros em `role=alert`; algumas superfícies da demo usam React Hook Form; outras estão comprimidas em componentes densos. Avaliar consistência, preservação de valor após erro, validação no servidor, confirmação de ações sensíveis e campos de consentimento.
- O projeto tem `vitest`, Playwright, Pytest e ESLint definidos; existe cobertura considerável de regras de domínio, auth policy, segurança WhatsApp, migrations e integrações. Não foram executados nesta auditoria.

## Segurança, dados e permissões

**Base existente:** sessões Supabase são verificadas no servidor; `organization_memberships` limita o tenant selecionado; RLS está nas migrations; alterações operacionais passam por RPCs com validação; administração exige registro de administrador; a API Flask valida membership/JWT. Essas estruturas são evidência de implementação, não uma prova de que todos os casos negativos passaram em produção.

**Riscos e lacunas para a próxima fase:**

1. A demo usa LocalStorage mutável no cliente e o seletor de perfil/organização é apenas apresentação, nunca controle de acesso.
2. Dados religiosos e notas pastorais podem ser sensíveis. Implementar limite de visibilidade por papel/campo, consentimento contextual, retenção, exportação/exclusão e trilha de acesso antes de dados reais.
3. Funções server actions precisam manter revalidação, validação de UUID e autorização de tenant no banco, sem confiar em campos hidden. Revisar matrizes por ação e abuso (rate limit, CSRF/session, replay/idempotência) antes de expansão.
4. Administradores da plataforma podem ver metadados e trilha administrativa, mas a UX e as políticas devem continuar vedando prontuários pastorais por padrão.
5. Proteger logs, IA, eventos, arquivos, exportações e integrações contra dados pessoais excessivos. Flags desativadas devem falhar fechadas; os nomes e defaults precisam ser auditados quando houver mudança de código.
6. Não houve consulta a dados remotos nem migrations aplicadas nesta auditoria. O histórico e esquema local foram apenas lidos.

## Arquitetura, performance e dívida técnica

- Next.js App Router é a UI/BFF. Flask separa apresentação/aplicação/domínio/infraestrutura. Supabase é a fronteira transacional/RLS. Redis, RabbitMQ/Celery e Gemini são opcionais pelo deployment; WhatsApp aparece sob componentes e flags.
- O legado `DemoProvider`/LocalStorage e as rotas Supabase coexistem com módulos de domínio separados. Migração incremental preserva velocidade de protótipo, mas nomes e links podem fazer usuários inferirem paridade de dados que não existe.
- Algumas telas e ações estão concentradas em componentes client grandes e linhas/minificações difíceis de rever; simplificar incrementalmente somente com alvos de teste e sem alterar o fluxo de negócios.
- O dashboard busca em paralelo contagens e listas; manter limites, índices e evitar novas leituras redundantes. A telemetria tem paginação e filtros, mas precisa de UX e precisão de unidades, timezone e dados faltantes.
- `output: standalone` é opt-in por `KOINON_STANDALONE`; Vercel segue build padrão. Isso preserva dois destinos, porém requer teste explícito de variáveis de runtime versus build-time na imagem self-hosted.
- Não há medição nesta auditoria de Web Vitals, bundle, resposta em rede lenta, escala de consulta ou CLS. Não inferir desempenho a partir de código ou da captura.

## Prioridades de descoberta

1. Validar o problema principal com líderes e secretaria de igrejas de diferentes tamanhos antes de congelar plano ou público.
2. Fechar o fluxo de visitante e cuidado com segurança e comunicação consentida, na experiência de produção existente.
3. Tornar onboarding, importação e configuração inicial confiáveis e instrumentados.
4. Construir grupos/voluntariado/agenda apenas após validar quem é responsável por cada ciclo operacional.
5. Adiar financeiro nativo e IA pastoril até requisitos, base legal, proteção, operação e demanda estarem comprovados.

## Limitações da auditoria

Leitura local do código e de documentação; sem entrevistas, clientes, banco remoto, navegadores, testes funcionais, auditoria manual assistiva, teste de penetração, profiling ou validação de ambiente de produção. Os registros são destinados a teste conforme informado. As capturas locais já alteradas foram inspecionadas visualmente sem sobrescrita.
