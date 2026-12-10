# SALMOS23 · Member Experience 01 — plano para aprovação

**Estado:** aprovado conceitualmente para iniciar ME 01 em 10/12/2026; detalhes de ME 02–05 permanecem propostos. A implementação ME 01 está registrada em [member-experience-01.md](member-experience-01.md).  
**Base auditada:** `launch/pre-launch-remediation-01` em `167b372` · branch de documentação `feature/member-experience-01`.  
**Decisão de escopo:** a comunidade autenticada é uma terceira experiência do produto, com a identidade do Koinon e composição própria. O MVP cobre conta, vínculo, Home, avisos, agenda, eventos e perfil. Notificações são uma caixa interna simples; push, chat, pagamentos, doações, gamificação, aplicativo nativo e integrações novas ficam fora desta entrega.

## 1. Auditoria da base

| Tema | Evidência no commit base | Decisão para ME |
| --- | --- | --- |
| Sessão e identidade | `src/lib/auth/session.ts`, `pilot-auth.ts`, ADR 0015 e contrato de autenticação: Supabase Auth SSR; Firebase com flags e identidade canônica | Reusar `getSessionUser` e o resolvedor canônico. Não criar outro Auth nem inferir vínculo por e-mail. Validar a prontidão real das flags antes de aceitar Firebase na comunidade. |
| Acesso | `organization_memberships` contém gestor/líder/colaborador; `/area` e `/platform` têm guardas próprias | Criar vínculo de membro separado, sem atribuir função administrativa. Rotas e RLS verificam conta, igreja ativa e vínculo ativo. |
| Igreja e pessoas | `organizations`, `congregations`, `people`, `communication_preferences` e operações People existentes | Reusar IDs, escopo e revisão de duplicidade. Pessoa sem conta continua válida. Conta pode ter vínculos expressos com mais de uma igreja. |
| Entrada pública | `signup_links`, formulário `/f`, QR e revisão em `supabase/migrations/20261210*` e `20261211*` | Reusar o padrão de link revogável/QR e revisão. O formulário público atual não é convite de conta nem prova de titularidade de um People existente. |
| Dados de eventos | Eventos, inscrições e presença aparecem na **demo/local repository**; não foi encontrada tabela operacional de eventos/agenda para o portal | Projetar uma fonte operacional única de eventos com projeções semanais/mensais; não reutilizar LocalStorage como fonte de produção. |
| Comunicação | Campanhas, preferências e infraestrutura WhatsApp têm finalidades próprias | Avisos internos publicados e notificações internas precisam de contratos próprios. Nunca converter consentimento de formulário em aceite de comunicação. |
| UI | `DESIGN.md`, `UX-CONTRACT.md`, `area-shell`, componentes e CSS existentes | Reusar primitivas, identidade, foco, estados e contratos de controles. Criar composição de comunidade sem transportar o dashboard pastoral. |

Esta é uma auditoria estática do commit, não um teste de banco remoto. O checkout original continha screenshots modificados e `supabase/.temp`; permaneceram intocados. As quatro imagens de referência foram recebidas posteriormente e analisadas em ME 01; não serão copiadas para ativos do produto.

## 2. Biblioteca de referências visuais

| Referência | Padrão a estudar/adaptar | Aplicação Salmos23 | Limite |
| --- | --- | --- | --- |
| [Blinkist](https://support.blinkist.com/en/articles/10033249-how-do-i-search-for-a-title-author-or-topic) | Hierarquia editorial e poucos destinos principais; coleções com títulos claros | Home abre com saudação, próximo compromisso e até três avisos úteis; navegação principal curta | Não copiar cards, cor, ilustração ou organização proprietária. “Barra flutuante” é hipótese visual, sujeita a contraste/teclado/safe area. |
| Revolut, conforme referência fornecida | Tour contextual e dicas próximas à ação | Tour inicia após primeira Home utilizável; coach mark aparece só quando o alvo existe e o usuário pode agir | Não inventar fluxo ou aparência específica da Revolut sem screenshots; nenhuma dica pode bloquear tarefa crítica. |
| [Klarna Inbox](https://www.klarna.com/international/press/klarna-launches-in-app-inbox-to-help-consumers-avoid-scams/) | Caixa autenticada de comunicações, origem reconhecível e leitura clara | Centro interno com agrupamento Hoje / Esta semana / Anteriores, data absoluta no detalhe e status lido | Não prometer espelhamento de e-mail/SMS/push; no MVP entram apenas eventos internos persistidos. |
| [stoic.](https://apps.apple.com/us/app/stoic-journal-mental-health/id1312926037), conforme referência fornecida | Ritmo calmo, saudação pessoal e calendário semanal enxuto | Faixa de sete dias, dia selecionado e agenda do dia, sem indicadores de “streak” | Não copiar linguagem de bem-estar, gamificação ou composição exata. |
| [web.dev · instalação](https://web.dev/learn/pwa/installation-prompt) | Promoção contextual de instalação quando suportada | Futuro convite discreto após uso recorrente; instruções próprias para iOS | Não exibir botão de instalação que não funciona, nem prometer acesso offline. |

**Observações das quatro imagens recebidas em 10/12/2026:**

- **Blinkist:** título “Home” domina o primeiro plano, seguido por seções editoriais com cabeçalho, descrição curta e conteúdo em faixas; a navegação translúcida flutua sobre conteúdo. Para Salmo23, usar a mesma ordem de leitura (saudação → próximo conteúdo → avisos/semana), mas reservar espaço inferior real para a barra e usar fundo opaco/contraste comprovado. O bloco de meta semanal e o carrossel de mídia não se aplicam à comunidade.
- **Revolut:** a dica tem âncora apontando para o controle, fundo escurecido, contador de etapa e ação “Next”. Para Salmo23, o coach mark terá alvo e explicação breve, contador “1 de 5” e ações Voltar/Avançar/Pular; em tela estreita, reposicionar como folha inferior. A camada escurecida não deve ocultar contexto crítico ou prender a navegação fora de um tour iniciado voluntariamente.
- **Klarna:** título forte, linhas sem cards, separadores leves, identidade da origem, resumo e agrupamento temporal. A captura exibe itens “Yesterday” sob “Today”; no Salmo23 o grupo será calculado da mesma data local exibida na linha, evitando essa inconsistência. Não usar avatar decorativo repetido se todos os itens já têm a mesma origem.
- **Stoic:** saudação com alto peso visual e faixa de sete dias com dia escolhido; muito espaço em branco. Para Salmo23, usar a faixa semanal como orientação da Agenda em ME 04. A Home ME 01 mantém saudação e respiro, sem cartões gigantes, contadores, “favoritos” ou botão central de criação que o membro não pode usar.

**Biblioteca a completar na revisão:** guardar screenshots autorizados das referências, com fonte, data, tela, viewport, padrão observado, decisão de adaptação e restrição de copyright; incluir também capturas do produto atual. Nenhum screenshot de concorrente foi incorporado neste plano.

## 3. Design System da comunidade

**Identidade e densidade.** Deep `#102D29`, Emerald `#258C78`, Mint `#8DDAB9`, Ivory `#F5F3EB` e Gold `#C9A76A` permanecem marca. Aplicar papéis semânticos já propostos em `docs/design/design-tokens.md` somente após aprovação e contraste por par. Emerald/branco mede 4,12:1 e não serve a texto normal AA; Gold/Ivory é decorativo. Não aprovar fonte nova nesta fase: Georgia/Arial são o estado atual; Fraunces/Geist continuam hipótese.

**Composição.** Começar em 320–430 px, padding lateral inicial de 16 px e escala de 4 px. Um título forte por tela, corpo de 14–16 px, agrupamento por espaço e divisores leves. Card somente para unidade de conteúdo clicável ou agrupamento funcional; evitar cards aninhados, sombras repetidas, bordas em todas as linhas e gradientes. A Home é editorial: saudação breve, igreja ativa, próximo evento, avisos recentes e acesso à semana. Sem métricas de gestão, gráficos ou linguagem de painel.

**Navegação.** Proposta de barra inferior para **Início, Avisos, Agenda, Eventos, Perfil**, com ícone + rótulo sempre visível. A central de notificações abre por ação rotulada no cabeçalho e fica acessível também em Perfil. A barra respeita `env(safe-area-inset-bottom)`, reserva espaço no conteúdo e não cobre CTA, teclado virtual, toast ou foco. Se a largura de 320 px não comportar cinco itens com alvo confortável e rótulo legível, testar agrupamento de Avisos/Notificações sem esconder destino; decidir por screenshot e teste de toque antes do código. No desktop, usar container de leitura e navegação lateral/superior proporcional, sem esticar cards até largura total.

**Primitivas e estados.** Reusar Button, Radix Dialog, inputs/select/date nativos quando o `UX-CONTRACT.md` os define, Lucide e mensagens de estado. Componentes propostos: `CommunityShell`, `BottomNavigation`, `ChurchSwitcher`, `EditorialAnnouncement`, `WeekStrip`, `EventRow`, `RSVPControl`, `NotificationGroup`, `ProfileSection`, `TourStep`, `CoachMark` e `AsyncState`. Cada um terá default, loading, vazio, erro recuperável, sucesso confirmado, desabilitado e foco quando aplicável. Skeleton estático mantém dimensões. CTA busy não anuncia sucesso antes de resposta persistida.

**Acessibilidade e movimento.** Meta WCAG 2.2 AA por fluxo: texto 4,5:1, texto grande e ícones significativos 3:1, alvo preferido 44×44 px, foco visível e não coberto, ordem semântica, zoom 200%, leitor de tela, teclado e toque. Movimento serve a confirmação/orientação, com 100–240 ms apenas onde necessário; `prefers-reduced-motion: reduce` remove transições não essenciais. Não usar animação contínua ou dependência nova para microinterações. Conteúdo pt-BR direto, sem religiosidade artificial; e.g. “Sua semana”, “Confirmar presença”, “Você ainda não tem eventos nesta semana”.

## 4. Mapa de navegação e inventário

```text
/login → cadastro de conta | recuperar senha → retorno seguro
       → acesso pendente / revisão de vínculo
/comunidade → avisos → detalhe
            → agenda → dia/semana → mês → detalhe do evento
            → eventos → detalhe → confirmar/cancelar presença
            → perfil → dados próprios / igreja ativa / preferências / ajuda
            → notificacoes → detalhe relacionado
/area → pessoas/acessos | avisos | agenda/eventos | ajuda de configuração
/platform → administração global, sem conteúdo pastoral por padrão
```

As cinco rotas `/comunidade` solicitadas são estáveis. As subrotas (`/comunidade/notificacoes`, detalhes, recuperação, cadastro) são propostas e serão fechadas na especificação de ME 01/02. Links diretos preservam intenção após login, desde que o vínculo autorize o destino. A escolha de igreja mostra apenas vínculos ativos; troca invalida dados exibidos da igreja anterior e solicita conteúdo no novo escopo.

| Tela/estado | Conteúdo principal | Ação prioritária |
| --- | --- | --- |
| Cadastro/login/recuperação | Identidade, orientação curta, campos com labels e erros de campo | Criar conta / entrar / solicitar recuperação |
| Acesso pendente | Estado real: aguardando aprovação, negado, revogado ou indisponível | Verificar situação / sair / pedir ajuda por canal definido |
| Seleção de igreja | Nome e localidade autorizados, igreja atual clara | Continuar na igreja escolhida |
| Home | Saudação, próximo encontro, avisos publicados, resumo da semana | Abrir próximo conteúdo útil |
| Avisos / detalhe | Fixados primeiro, depois publicação recente; autor institucional e data | Ler aviso |
| Agenda | Faixa semanal de 7 dias, lista do dia e alternância para mês | Ver evento |
| Eventos / detalhe | Data, horário, fuso, local, lotação/estado e presença | Confirmar ou cancelar presença |
| Notificações | Grupos temporais, não lidas, origem e destino | Abrir item |
| Perfil | Dados próprios mínimos, igreja ativa, preferências e ajuda | Revisar dados / reiniciar tutorial |
| Pastoral: publicação/evento | Rascunho, audiência, prévia, publicação/cancelamento, histórico | Confirmar alteração |

## 5. Fluxos de interação e onboarding

**Conta e vínculo:** abrir link/QR da igreja → identificar a igreja sem revelar pessoas → criar/entrar na conta já suportada → verificar posse da identidade → solicitar vínculo. Se People encontrar possível cadastro, criar pedido de revisão; somente equipe autorizada confirma com evidência adicional definida pela igreja, nunca por nome/telefone/e-mail coincidente isolado. Resposta pública neutra evita enumeração. Aprovação cria vínculo com escopo preciso; negação/revogação tem mensagem e trilha. Consentimento de comunicação é escolha separada por canal e finalidade. Igreja suspensa mostra estado indisponível e impede conteúdo.

**Recuperação:** solicitar por e-mail de conta, retorno neutro, link de uso único/expiração conforme provedor Auth vigente, nova senha e volta ao destino autorizado. Não confirmar se a conta existe. **Seleção de igreja:** se há um vínculo ativo, entrar direto; se há vários, pedir escolha e permitir troca posterior; sem vínculo, acesso pendente. **Presença:** abrir evento publicado → confirmar → resposta persistida → mostrar estado e opção de cancelar até o limite definido; evento cancelado/lotado/encerrado explica o motivo e bloqueia ação. **Notificações:** abrir central → grupos por data local → abrir destino autorizado; item sem destino disponível permanece legível sem expor outro tenant.

**Motor reutilizável de tours:** definição versionada por `tour_id`, `version`, `audience`, `steps` e `target_key` estável; engine compartilha navegação **Avançar, Voltar, Pular, Concluir, Reiniciar**. Estado por identidade canônica + tour + versão, com `last_step`, `status` (`not_started`, `in_progress`, `completed`, `skipped`) e timestamps. Completo/pulado não abre automaticamente outra vez; versão nova só reabre se houver mudança essencial e regra de migração explícita. Reinício é ação voluntária em Perfil/Ajuda. Progressão salva no servidor, idempotente, nunca em LocalStorage como fonte de verdade; dados de tour não contêm PII. Nenhum tour bloqueia acesso a tarefa; Escape e controles equivalentes por teclado fecham a dica. Foco vai ao painel de orientação e retorna ao gatilho/alvo, sem prender o usuário na navegação comum. Se alvo não existe por permissão, viewport ou carregamento, pular etapa com explicação ou oferecer modo sem âncora. Coach marks ficam abaixo de modais e não cobrem campos/CTA; em 320 px usar bottom sheet simples. Respeitar reduced motion.

| Público | Sequência curta | Gatilho |
| --- | --- | --- |
| Membro | Home → avisos → agenda → eventos/presença → perfil/igreja | Primeira entrada com vínculo ativo e Home carregada; oferta discreta, não overlay automático repetido |
| Pastor/gestor | Configurar igreja/congregação → cadastrar pessoas → preparar convites/link → rascunhar/publicar aviso → agenda/evento → comunicação e consentimento | Primeira entrada com papel autorizado; etapas sem recurso ativo são marcadas “a configurar”, não simuladas |

O tour pastoral deve validar permissões por etapa: colaborador não recebe instrução para publicar se não pode publicar. A configuração de igreja existente fica em `/platform`; definir na ME 01 quais ações o gestor pode solicitar ou editar em `/area` sem aumentar sua autoridade. Medir apenas conclusão/abandono por etapa, sem dados pessoais ou conteúdo pastoral.

**PWA:** manter como evolução. Quando houver manifest, ícones, HTTPS, experiência de rede e teste por navegador, oferecer instalação após uso com valor percebido e opção “Agora não”. Em navegadores com `beforeinstallprompt`, acionar apenas por gesto; em iOS/Safari, mostrar instruções de Compartilhar → Adicionar à Tela de Início. Não afirmar offline para avisos/eventos sensíveis sem política de cache, logout e limpeza verificados.

## 6. Arquitetura e dados propostos

```mermaid
flowchart LR
  M[Membro] --> C[Next.js /comunidade]
  P[Equipe] --> A[Next.js /area]
  G[Admin global] --> X[Next.js /platform]
  C --> B[BFF: sessão, escopo e DTO mínimo]
  A --> B
  X --> B
  B --> S[Supabase Auth + PostgreSQL/RLS]
  S --> I[identidade canônica]
  S --> O[organizações e People]
  S --> N[avisos, eventos e vínculos de membro]
```

Usar um evento operacional como fonte de verdade; Agenda, lista de Eventos, Home e notificações são leituras/projeções dele. Recorrência gera ocorrências identificáveis, com exceção/cancelamento por ocorrência; presença referencia ocorrência, não uma data solta. Não substituir campanhas de comunicação por avisos; publicação interna é domínio distinto.

```mermaid
erDiagram
  identities ||--o{ member_access : possui
  organizations ||--o{ member_access : autoriza
  congregations ||--o{ member_access : opcional
  people ||--o{ member_access : vincula
  organizations ||--o{ announcements : publica
  congregations ||--o{ announcement_targets : recebe
  announcements ||--o{ announcement_targets : segmenta
  organizations ||--o{ events : organiza
  events ||--o{ event_occurrences : gera
  event_occurrences ||--o{ event_rsvps : recebe
  member_access ||--o{ event_rsvps : confirma
  identities ||--o{ tour_progress : registra
  identities ||--o{ member_notifications : recebe
```

| Entidade nova proposta | Campos/constraints essenciais | Índices e política de leitura/escrita |
| --- | --- | --- |
| `member_access` | `id`, `organization_id`, `congregation_id?`, `person_id`, `identity_id`, `status`, `approved_by/at`, `revoked_at`; FKs compostas por `organization_id`; unicidade de vínculo ativo por pessoa/igreja e identidade/pessoa; status explícito | `(identity_id,status)`, `(organization_id,status)`; só o próprio titular lê seu vínculo mínimo; gestor autorizado aprova/revoga via contrato auditado |
| `member_link_requests` | identidade, igreja, candidato People opcional, status, evidência mínima/expiração; nunca guardar prova sensível em texto livre | `(organization_id,status,created_at)`; solicitante vê estado mínimo, revisor autorizado vê fila restrita |
| `announcements` + `announcement_targets` | título, corpo limitado, rascunho/publicado/arquivado, `published_at`, `pinned_until?`, autor; alvo por congregação; revisão de publicação | `(organization_id,status,published_at desc)`, `(organization_id,pinned_until)`; membro só lê publicado e alvo autorizado; escrita apenas papel pastoral habilitado |
| `events` + `event_occurrences` | organização, congregação/alvo, título, local, timezone IANA, início/fim, regra de recorrência restrita, capacidade opcional, estado de publicação/cancelamento; ocorrência com chave estável e override | `(organization_id,starts_at)`, `(event_id,starts_at)`; agenda e eventos leem ocorrências publicadas e autorizadas; edição auditada |
| `event_rsvps` | `organization_id`, `occurrence_id`, `member_access_id`, estado e timestamps; `unique(organization_id,occurrence_id,member_access_id)`; FKs compostas; transição idempotente | `(member_access_id,created_at desc)`; titular confirma/cancela apenas a própria presença; equipe vê contagem, lista nominal só se necessária e autorizada |
| `member_notifications` | identidade, igreja, tipo permitido, referência de objeto, `created_at`, `read_at`; conteúdo mínimo, sem snapshot pastoral | `(identity_id,created_at desc)`, `(identity_id,read_at)`; apenas destinatário; destino reautoriza ao abrir |
| `tour_progress` | identidade, `tour_id`, versão, status, etapa e timestamps; `unique(identity_id,tour_id,version)` | `(identity_id,tour_id)`; titular lê/escreve progresso validado; sem payload livre |

RLS proposta: toda política operacional exige identidade canônica ativa, organização ativa, vínculo de membro ativo e escopo de congregação/alvo. `auth.uid()` isolado ou `organization_id` do cliente não bastam. O BFF autoriza novamente e retorna DTOs com campos mínimos; ações de publicação/aprovação são server-side, auditadas e transacionais. `platform_admin` não ganha acesso automático a conteúdo de People, notas pastorais, jornadas, prontuários ou finanças. Menores exigem regra específica de responsável e conteúdo apropriado antes de habilitar autocadastro. Detalhes de base legal, retenção e comunicação devem passar por revisão LGPD antes de dados reais.

## 7. Matriz de permissões proposta

| Recurso | Admin global | Gestor | Colaborador autorizado | Membro |
| --- | --- | --- | --- | --- |
| Configuração e status da igreja | Gerir cadastro/status | Ver e solicitar/editar apenas campos delegados | Não | Ver nome/local da própria igreja |
| People e vínculo de conta | Sem leitura pastoral por padrão | Revisar vínculo, aprovar/revogar, dedupe | Apenas tarefa expressamente delegada | Ver/solicitar correção de dados próprios mínimos |
| Avisos | Sem conteúdo por padrão | Criar, publicar, fixar, arquivar | Rascunhar/publicar só se delegado | Ler publicados para sua audiência |
| Eventos e presença | Sem lista nominal por padrão | Criar/cancelar; ver presença necessária | Operar eventos delegados | Ler publicados; confirmar/cancelar a própria presença |
| Notificações e tour | Apenas próprios | Apenas próprios | Apenas próprios | Apenas próprios |
| Notas pastorais, jornadas privadas, finanças | Sem acesso por este plano | Conforme contratos existentes, nunca via comunidade | Conforme contratos existentes | Nenhum |

`lider` existe na base administrativa, mas não equivale a `membro`; suas permissões efetivas precisam ser declaradas por operação antes da implementação. Uma identidade que tenha papéis múltiplos escolhe a superfície e a igreja, sem herdar privilégio no portal.

## 8. Roadmap, aceite e riscos

| Fase | Entrega mínima | Critério de aceite |
| --- | --- | --- |
| ME 01 · identidade e vínculo | Cadastro/login/recuperação sobre Auth vigente; solicitação/revisão de vínculo; igreja ativa; acesso pendente | Usuário sem vínculo não lê conteúdo; vínculo com People exige prova/revisão; duas igrejas isoladas; revogação e suspensão bloqueiam; nenhum consentimento implícito. |
| ME 02 · portal e perfil | Shell mobile, Home, seleção de igreja, dados próprios, componentes de estado; tour do membro | 320/390/768/1280 sem overflow; barra segura; foco/zoom/teclado; tour conclui/pula/reinicia individualmente; Home não expõe dados pastorais. |
| ME 03 · avisos | Rascunho, publicação, fixação e segmentação; lista e detalhe; central interna mínima | Rascunho nunca visível ao membro; audiência testada por igreja/congregação; status de leitura próprio; auditoria da publicação. |
| ME 04 · agenda e eventos | Fonte única, recorrência limitada, semana/mês, detalhe e RSVP | Ocorrência/cancelamento consistentes; fuso claro; confirmação idempotente; capacidade/limite aplicados no servidor; dados de outra igreja inacessíveis. |
| ME 05 · segurança e acabamento | Matriz/RLS, testes integrados, estados, screenshots, desempenho e revisão LGPD | Testes negativos multi-tenant e de revogação; fluxos críticos acessíveis; screenshots aprovados; medições reais registradas. |

**Riscos que bloqueiam implementação:** titularidade de People sem prova suficiente; colisão entre papel administrativo e vínculo de membro; flags Firebase em estado diferente entre ambientes; evento de demo confundido com dado operacional; recorrência/lotação sem transação; conteúdo religioso sensível em cache, notificação ou log; menor sem autorização de responsável; tratamento de suspensão/revogação em sessão já aberta. Resolver em contratos/testes antes de abertura pública.

**Recomendação de início:** aprovar primeiro ME 01 com fluxo de conta e revisão de vínculo em protótipo navegável, duas igrejas fictícias e política negativa de acesso. Só então especificar banco/migrations e UI. Não fazer deploy, merge, migrations ou alterações remotas nesta fase.

## 9. Validação visual e funcional planejada

1. Montar matriz de capturas com dados fictícios, mesmo conteúdo e estados em 320×700, 390×844, 768×1024, 1280×800 e desktop largo; retrato/paisagem, 100%/200% de zoom. Screenshots de antes/depois devem ter commit, viewport, navegador, data e dono; não sobrescrever os existentes modificados no checkout original.
2. Revisar login, recuperação, pendente, escolha de igreja, Home, avisos, calendário semana/mês, detalhe/RSVP, notificações, perfil e ambos os tours. Para cada tela: loading, vazio, erro, sucesso, conteúdo longo, sessão expirada e igreja suspensa quando aplicável.
3. Critérios objetivos: zero overflow horizontal da página; nenhuma ação coberta pela barra/teclado; todos os destinos principais alcançáveis em até dois toques a partir da Home; alvo de ação móvel preferido ≥44×44 px; texto normal ≥4,5:1; foco visível; cabeçalho e ação primária identificáveis sem rolar em viewport de 390×844 quando o conteúdo permitir; no máximo uma ação visualmente primária por bloco.
4. Revisão manual de teclado/leitor de tela e automação a11y; registrar defeito com passo, navegador, viewport, esperado/observado. Medir Web Vitals/CLS e bytes JS em celular de entrada após implementação; não inferir desempenho da proposta. Tour e barra precisam passar por reduced motion e teclado virtual.
5. Testes de política com identidades de duas igrejas, membro sem vínculo, vínculo revogado, organização suspensa, rascunho, audiência diferente, RSVP de terceiro e abertura por link direto. Usar fixtures; nunca dados de membros reais.

**Pontos para aprovação do plano:** cinco destinos da barra em 320 px; modo de seleção entre várias igrejas; critérios de prova para vincular People; autoridade pastoral para publicar avisos/eventos; limites de RSVP/recorrência; escopo da caixa interna de notificações. Até decisão, são propostas, não contratos implementados.
