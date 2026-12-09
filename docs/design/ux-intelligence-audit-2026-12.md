# UX Intelligence & Engineering Quality · auditoria e plano

**Data:** 2026-12-08 · **Base:** `ux/signup-modal-journey-custom` (`5b3cb62`) · **Estado:** diagnóstico e proposta. Nenhuma interface foi alterada; nada aqui está aprovado.

O pedido chama o produto de **Salmo23**. Esse nome não aparece no repositório (`git grep -i salmo` vazio). Nada foi renomeado; falta decidir se é o novo nome comercial.

## 0. Método e limites

- Impeccable `audit` e `critique` seguidos pelo roteiro, **manualmente**. ⚠️ DEGRADED: single-context. O detector (binário de terceiro) não foi executado e não houve subagentes, por pedido de revisão de scripts e economia de tokens.
- Superpowers `writing-plans` disponível. O plano abaixo é por fases; o plano tarefa a tarefa (com testes) se escreve por fase, depois da aprovação.
- Telas: `next dev` local com Supabase e Firebase esvaziados por variável de ambiente e `NEXT_TELEMETRY_DISABLED=1`. Só dados sintéticos (`/visual-test/*`, `/demo/gestor`, `/`, `/login`) a 375 e 1280 px.
- **Não verificado:** telas autenticadas reais (Pessoas, perfil, Care legado, Flow, Connect, plataforma), avaliadas só pelo código; leitor de tela; navegação por teclado ponta a ponta; zoom 200%; aparelho real; desempenho de produção (sem build, sem Web Vitals); usuários reais.

## 1. Ferramentas de terceiros (ação do operador)

- O plugin Impeccable registra hooks em `SessionStart`, a cada `Edit`/`Write` e em `Stop`. O launcher baixa um binário do GitHub (checksum conferido contra o manifesto do próprio plugin). Ele **já está instalado** em `~/.impeccable/bin/0.1.35/` e o hook já gravou estado (`.impeccable/`, ignorado por `.git/info/exclude`).
- Os comandos de crítica podem enviar relatórios para um serviço do Impeccable ("Saved to Impeccable"). Não foi usado. Não foi possível verificar se o binário coleta telemetria.
- Recomendação: desligar o hook neste projeto (`hook.enabled: false` em `.impeccable/config.local.json`, ou `IMPECCABLE_HOOK_DISABLED=1`) até alguém aprovar o binário. Não alterei a configuração.

## 2. Skills: inventário, conflitos e redundâncias

19 skills em `.agents/skills/`; os 19 adapters em `.claude/skills/` estão em dia (`sync --check`). Catálogo e precedência em `docs/ai/SKILLS-INDEX.md`.

| Achado | Efeito | Proposta |
|---|---|---|
| Impeccable e Superpowers (plugins) não estão no índice nem na ordem de precedência | Impeccable pede para redesenhar com "ambição" e escrever `PRODUCT.md`/`DESIGN.md`; Superpowers exige se invocar antes de qualquer resposta | Registrar ambos como helpers subordinados a `koinon-design-system` e à política de tokens |
| `koinon-design-system`, `emil-design-eng`, `design-taste-frontend`, Impeccable sobrepõem "polimento visual" | Orientações concorrentes | Dono único: `koinon-design-system`. Impeccable só para `critique`/`audit` |
| Sete skills de motion (`animate`, `review-animations`, `remove-animations`, `transitions-polish`, `animation-performance`, `emil-design-eng`, Impeccable `animate`) para um produto quase sem motion | Custo de contexto, gatilhos ambíguos | Manter `remove-animations` e `animation-performance`; demais só manuais |
| `learn-taste`, `break-ui`, `koinon-react-bits` | Uso raro | Manter manuais |

## 3. Documentação

- `UX-CONTRACT.md` descreve **só a demonstração** (`DemoProvider`, `sections.tsx`, LocalStorage). A área operacional não tem contrato de feedback, formulário, confirmação nem tabela. É a maior lacuna.
- Três fontes de tokens divergem: `docs/design/design-tokens.md`, `design-system-v2-spec.md` e o que o código usa (`--k-*` em `src/app/workspace.css`). Ex.: texto secundário `#63716C` no guia e `#52645d` no código; erro `#B91C1C` e `#a33e38`.
- `DESIGN.md` é "proposta normativa"; `design-strategy-v2` e a spec são candidatas. Não há nada formalmente aprovado além da identidade.
- Não há `PRODUCT.md`; o conteúdo equivalente está em `docs/product/` (auditoria de commit antigo, anterior a jornadas, links e WhatsApp) e `user-journeys.md` (hipóteses, sem pesquisa).
- ADR 0014 segue "proposto" com decisão em aberto sobre jornadas por pessoa.

## 4. Audit técnico: 12/20 (aceitável, trabalho relevante)

| Dimensão | Nota | Evidência principal |
|---|---|---|
| Acessibilidade | 3 | 0 falhas de contraste de texto nas telas medidas, 0 campos sem rótulo, skip link, `aria-current`, live regions em 32 arquivos. Faltam: texto pequeno, links de 16–21 px de altura |
| Desempenho | 2 (não medido) | `globals.css` com ~57 KB em 85 linhas carregado em toda rota; marketing, demo, Care e produto juntos |
| Tema e tokens | 2 | 328 ocorrências de hex, 176 cores distintas; dois conjuntos de variáveis (`--muted`/`--line` e `--k-*`) |
| Responsividade | 3 | Sem overflow horizontal em nenhuma tela medida; maioria dos alvos abaixo de 44 px (40 de 48 no editor de jornada); 14 larguras de breakpoint diferentes |
| Integridade | 2 | Produto e demo são duas interfaces distintas; 115 `<button>` crus contra 53 `<Button>` |

**Veredito:** a casca operacional é própria e coerente (verde, serifada nos títulos, navegação por domínio). Os módulos por dentro divergem entre si.

Tipografia: das declarações em px/rem, cerca de 70 estão entre 8 e 11 px (48 só em 11 px), abaixo do mínimo de 12 px de `typography.md`. Visível: 10–13 textos abaixo de 12 px no dashboard e no editor; 28–29 na landing.

## 5. Critique (modo Operate): 20/36, faixa aceitável

| Heurística | Nota | Observação |
|---|---|---|
| Visibilidade do estado | 3 | `pending`/"Salvando" nos painéis; estados vazio/erro/restrito no dashboard |
| Linguagem do mundo real | 2 | UUID, "migration", "GREEN", nomes Care/Flow/Connect |
| Controle e liberdade | 3 | Confirmação de descarte no modal de links |
| Consistência | 2 | Dois sistemas visuais; módulos com CSS próprio |
| Prevenção de erro | 2 | Identificador digitado à mão |
| Reconhecer, não lembrar | 2 | Idem |
| Flexibilidade/eficiência | n/a | Não há busca global nem atalhos; avaliar na fase 4 |
| Estética e minimalismo | 3 | Limpo, mas o dashboard repete acessos em cartões |
| Recuperação de erro | 2 | Mensagens de erro falam com o desenvolvedor |
| Ajuda e documentação | 1 | Sem primeiro uso guiado nem ajuda contextual |

Nove heurísticas pontuadas; flexibilidade ficou de fora.

**O que funciona:** dashboard organizado por "o que precisa de atenção"; editor de jornada com prévia ao lado e texto que diz claramente que nada é enviado; formulário público curto, com consentimento explícito e boa leitura no celular; mover cartão por select além de arrastar.

### Quem tem pouca familiaridade com tecnologia

- Atribuir responsável no Care exige colar um UUID. Na prática, a tarefa não se completa.
- No celular, o dashboard mostra título e cinco cartões antes de "Minhas prioridades" (página de 2245 px).
- A barra inferior tem 3 destinos; Jornadas e Comunicação ficam no menu.
- "Jornadas" aparece como menu e como indicador que leva a "Cuidado pastoral".
- O editor de jornada tem 3371 px no celular, com todas as etapas abertas.
- Não há roteiro de primeiro uso (organização, equipe, primeiro link, primeira jornada).

## 6. Achados priorizados

| ID | P | Achado | Evidência | Correção proposta |
|---|---|---|---|---|
| F1 | **P0** | Responsável digitado como UUID | `src/components/care-panel.tsx:60` | Select de pessoas da equipe, reutilizando a lista que o editor já usa (`getJourneyAssignees`, `src/lib/care-journeys.ts`). Mesma action e mesma autorização; sem migration |
| F2 | P1 | Erros expõem "migration" ao usuário final | `src/app/area/[module]/page.tsx` (Care, Flow), comunicação | Mensagem com próximo passo; detalhe só no log |
| F3 | P1 | Texto de 8–11 px | CSS global e de módulos | Piso de 12 px; corpo 14–16 px |
| F4 | P1 | Prioridades do dia abaixo da dobra no celular | `area-dashboard.tsx`, 375 px | Prioridades primeiro; indicadores em faixa compacta; remover "Acesso rápido" redundante |
| F5 | P1 (comercial) | Demo mostra ~14 áreas; produto tem 6 e outra aparência | `/demo/gestor` x `area-shell-client.tsx` | Roteiro de venda que não prometa o que não existe; depois alinhar a demo à casca operacional |
| F6 | P1 | Sem contrato de UX operacional | `UX-CONTRACT.md` | Escrever contrato (feedback, confirmação, formulário, tabela, vazio, erro) |
| F7 | P2 | Alvos pequenos: links de 16–21 px; controles abaixo de 44 px no celular | medição 375 px | Área de toque 44 px em ações frequentes (a exceção de espaçamento WCAG pode cobrir parte) |
| F8 | P2 | Jargão no WhatsApp: "ID do número", "GREEN", conta Business | `whatsapp-center.tsx` | Traduzir estado; recolher dados técnicos |
| F9 | P2 | Editor de jornada muito longo no celular | `journey-editor.tsx` | Etapas recolhíveis com resumo |
| F10 | P2 | Vínculo de acesso por UUID na plataforma | `src/app/platform/acessos/page.tsx` | Busca por e-mail, só com desenho de segurança (`koinon-security`) |
| F11 | P2 | Tokens duplicados e hex soltos | CSS | Fase 2 |
| F12 | P2 | Sem onboarding | não há fluxo | Checklist por papel |
| F13 | P3 | `confirm()` nativo | `account-linking-card.tsx` | `Dialog` compartilhado |
| F14 | P3 | 404 padrão em inglês e preto (visto em `/demo/church`) | sem `not-found.tsx` | Página 404 em português |

A verificar antes de agir: contraste do verde `#258C78` em textos pequenos nas telas não medidas (Connect, Care); o par com branco dá 4,12:1.

## 7. Design system proposto (reuso, sem biblioteca nova)

1. **Uma fonte de tokens:** os `--k-*` de `workspace.css` viram a verdade; guias passam a descrevê-los. Aliases antigos (`--muted`, `--line`, `--emerald`, `--deep`) apontam para eles, sem mudança visual.
2. **Identidade:** verde profundo na navegação, `--k-action` `#176b59` na ação, dourado só em acento. Sem cor própria por módulo (hoje Care usa roxo).
3. **Tipo:** Georgia/Arial mantidas. Escala curta: 12, 14, 16, 20, 24, 32.
4. **Componentes:** manter `Button`, `Dialog`, `Skeleton`, Radix, Lucide, select e data nativos. Extrair do que já existe apenas: `PageHeader`, `EmptyState` (já há), `Field` (rótulo, ajuda, erro), `Status` (texto + ícone), `DataList` (tabela que vira lista no celular).
5. **Composição:** listas com divisórias em vez de cartão por dado; um cartão agrupa uma tarefa; sem gradiente decorativo; motion só para abrir, fechar e confirmar.
6. **Referências, só o princípio:** hierarquia de números (Origin), contexto e teclado (Linear), visões salvas de pessoas (Attio), processo editável (Notion).
7. **Linguagem própria:** o "próximo passo" como unidade visual do produto (quem, o quê, até quando), igual no dashboard, no Care, na jornada e no perfil.

## 8. Personalização

| Nível | Oportunidade | Base existente | Custo e cuidado |
|---|---|---|---|
| Indivíduo | Visões salvas de Pessoas | filtros já vão na URL | Baixo; começar sem banco |
| Indivíduo | Densidade e tamanho do texto | preferência da sidebar em `localStorage` | Baixo; depende de tokens |
| Indivíduo | Ordem e itens do início | dashboard por blocos | Médio; sincronizar exige tabela nova com RLS |
| Organização | Modelos de jornada e responsáveis padrão | construtor 06B | Já existe; falta orientar |
| Organização | Vocabulário (célula, grupo, congregação) | não há | Médio; migration nova |
| Organização | Módulos visíveis | navegação em um só array | Médio; esconder menu **não** é autorização |
| Organização | Logo no cadastro público e QR | links de cadastro | Médio; upload exige revisão de segurança; cor livre fica fora por contraste |

## 9. Plano por fases

Lançamento controlado em 12–13/12. Antes dele, só a fase 0.

| Fase | Entrega | Impacto | Risco | Esforço | Comercial | Aceite |
|---|---|---|---|---|---|---|
| **0** (antes do lançamento, se aprovada) | F1, F2; roteiro de demo (F5) | Muito alto | Baixo | 0,5–1 dia | Alto | Atribuir responsável sem digitar ID; Playwright; nenhuma mensagem com "migration" |
| **1** Clareza | F6, F3, F4, F7, F8, F14 | Alto | Baixo | 3–5 dias | Alto | Contrato escrito; 0 texto < 12 px; prioridades visíveis em 375×812 |
| **2** Fundação | Tokens únicos, aliases, 5 componentes, CSS por domínio (F11, F13) | Médio | Médio (regressão visual) | 1–2 semanas | Médio | Capturas antes/depois iguais; hex fora dos tokens zerado nos módulos migrados |
| **3** Primeiro uso | Checklist por papel, vazios com próximo passo, ajuda curta, F9 | Alto | Baixo | 1 semana | Alto | Teste com 5 pessoas pouco familiarizadas: cadastrar link, atribuir e concluir um passo sem ajuda |
| **4** Produtividade e personalização | Visões salvas, densidade, vocabulário, busca autorizada | Médio | Médio/alto (RLS) | 2+ semanas | Médio/alto | Migrations só novas; testes entre organizações |

Esforços são estimativas sem medição de velocidade da equipe.

**Regras em todas as fases:** sem segundo motor de jornadas, automações ou inteligência; migrations aplicadas intocadas; RLS, autorização canônica, isolamento e auditoria preservados; sem deploy, merge ou Supabase remoto; auditoria visual só com dados sintéticos.

## 10. Decisões em aberto

1. Aprovar a fase 0 antes do lançamento?
2. "Salmo23" é o novo nome?
3. Desligar o hook do Impeccable neste projeto?
4. A demo continua como peça comercial ou passa a espelhar o produto?

## 11. Pendência: Kanban com as etapas das jornadas personalizadas

**Implementado em 2026-12-09** (`0b87ff1`), exceto o item 4 (reatribuição). O texto abaixo registra a situação anterior.

**Situação (verificado no código em 2026-12-09):** não implementado. O quadro de Cuidado tem seis etapas fixas (`careStages` em `care-panel.tsx`) e consulta só jornadas sem `definition_version_id`. As jornadas personalizadas aparecem acima, em lista de cartões (`journey-instances.tsx`). Também não há como trocar o responsável de uma jornada personalizada já iniciada: o cartão não o mostra e não existe RPC para isso.

**Plano (aguarda aprovação):**

1. Em "Jornadas personalizadas", seletor de jornada publicada e alternância lista/quadro. Colunas = etapas da versão; cartões = instâncias na etapa atual.
2. Versões diferentes têm etapas diferentes: um quadro por versão, com a versão no nome. A consulta passa a trazer `definition_version_id`.
3. Mover só significa "Concluir etapa" (`complete_care_journey_step`). Sem arrastar livre, sem voltar etapa e sem segundo motor. Sem migration. Estimativa: 1 a 2 dias, com Vitest e um passo no fluxo autenticado.
4. Separado, com revisão de segurança: reatribuir responsável de uma instância exige RPC e migration novas.

O quadro legado de seis etapas permanece como está.

## 12. Cuidado unificado (2026-12-09)

Cabeçalho, indicadores por pessoa única e abas Acompanhamentos, Tarefas e Histórico; jornada personalizada como visão principal e legado selecionável. Limitação documentada: tarefa vinculada à jornada, não à etapa; tarefa criada não é editável pela tela. Detalhes em `docs/superpowers/specs/2026-12-09-care-unification-design.md`.
