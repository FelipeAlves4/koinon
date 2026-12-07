# Evolução de produto 04 — Pessoas 2.0

**Data da pesquisa e implementação:** 2026-12-07 · **Branch:** `codex/koinon-product-evolution` · **Base:** `0e7516f`

## Auditoria inicial

O módulo operacional usa `/area/pessoas` no segmento `src/app/area/[module]/page.tsx` e `/area/pessoas/[id]`. A listagem anterior buscava todos os registros com telefone e e-mail, transferia a base inteira ao `PeoplePanel` e fazia filtros/paginação no navegador. O perfil já lia a pessoa, visitas, jornada, tarefas, preferências e histórico, mas juntava tarefas a Acompanhamento, apresentava dados densos e usava um diálogo sem contenção de foco para cadastro e visita. Ações existentes: `save_person`, `set_person_archived`, `set_communication_consent` e as RPCs de Cuidado para jornada, visita e tarefa. Connect reutiliza `save_person` para criação confirmada; a demonstração local é outro repositório e não participa destas rotas.

O esquema `people` contém organização, congregação, nome, situação, telefone, e-mail, datas e grupo familiar opcional. `visits`, `journeys`, `care_tasks`, `communication_preferences` e `people_audit_log` são entidades relacionadas. As migrations de People e Care usam FKs compostas por organização e RLS de leitura para `gestor`; as RPCs de escrita verificam membership de gestor, vínculo da congregação e pessoa, e registram auditoria. `getAreaContext` resolve somente uma organização com membership ativo. Não existe contrato aprovado para leitura de notas pastorais em listagens amplas, nome de responsável a partir de `assigned_user_id`, busca global, importação/exportação ou mensagens reais nesta tela.

## Funcionalidades e UX entregues

- **Listagem:** consulta server-side com `range` de dez registros, `count: exact`, ordenação estável, busca literal por nome, filtros de situação e congregação autorizada, parâmetros na URL, limpeza de filtros e paginação por links. A tabela usa somente ID, nome, situação, congregação e data. Telefone e e-mail só são lidos no perfil autorizado. No mobile, as linhas viram blocos rotulados; não há rolagem horizontal da página.
- **Cadastro e edição:** formulário Radix com foco contido, nome/situação/congregação obrigatórios, visitante como situação inicial, telefone/e-mail opcionais, validação HTML e Zod, envio desativado enquanto pendente, erro persistente, retorno ao perfil e confirmação após persistência. A verificação orientativa de duplicidade consulta apenas e-mail ou telefone exato na mesma organização sob RLS; a pessoa pode revisar o perfil encontrado ou confirmar o novo cadastro. Não há merge automático nem garantia contra corrida concorrente.
- **Perfil:** visão geral com próxima tarefa pendente, etapa/prazo de acompanhamento e último contato registrado; seções de cadastro, visitas, acompanhamento, tarefas, comunicação, consentimentos e histórico. Visitas, tarefas e histórico são limitados com texto explícito. O vínculo com Cuidado preserva `org` na navegação; a próxima ação usa a RPC `save_care_task`, atribuída pela regra existente à conta autenticada. Nenhuma nota de visita é carregada para o resumo.
- **Operações:** consentimento por finalidade continua explícito e revogável, sem autorização presumida ao cadastrar. Arquivar e reativar exigem confirmação; o banco preserva a situação anterior. Pessoas sem papel de gestor recebem estado restrito antes das consultas do módulo. Falhas de leitura mostram estado indisponível, sem fingir listas vazias ou contagens zero.

Busca automática com debounce não foi adicionada: aplicar filtros é uma ação explícita, evitando uma consulta por tecla e permitindo compartilhar a URL. A meta de cadastrar visitante em 60 segundos e localizar pessoa em 10 segundos não foi medida; segue como hipótese de usabilidade.

## Segurança, privacidade e arquitetura

Identidade vem de Supabase Auth SSR; organização é resolvida pelo membership ativo; a rota verifica `gestor` antes de consultar; cada leitura usa `organization_id` e RLS. As Server Actions revalidam sessão, papel e organização antes da RPC, que segue como autoridade final. IDs e filtros recebidos por URL/formulário não concedem acesso. Não foram adicionados `service_role`, migrations, provedores externos, transmissão de dados pessoais, gravações em demo ou alterações remotas.

O cadastro não afirma base legal nem ativa contato. A escolha da base legal, retenção, exclusão, exportação por titular, documentação de finalidades, limites de notas pastorais por papel/campo e resposta a incidentes continuam pendentes de decisão do controlador e revisão jurídica. A [ANPD](https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes) distingue hipóteses legais para dados comuns e sensíveis e trata filiação/convicção religiosa como dado sensível; a UI não toma essa decisão por conta própria.

## Pesquisa oficial consultada

| Fonte, consultada em 2026-12-07 | Aprendizado aplicado ou limite |
| --- | --- |
| [Planning Center People](https://www.planningcenter.com/people) | Perfis, listas e workflows conectam registro e próxima ação; adotamos navegação contextual, sem reproduzir telas. |
| [Attio records](https://attio.com/help/reference/managing-your-data/records/create-and-view-records) e [views](https://attio.com/help/reference/managing-your-data/views/filter-and-sort-views) | Filtros e contexto do registro orientaram organização da lista e perfil. |
| [HubSpot records](https://knowledge.hubspot.com/records/view-and-filter-records) e [duplicidades](https://knowledge.hubspot.com/records/manage-duplicate-records) | Busca/tabela e revisão humana de possível duplicidade; não implementamos merge automático. |
| [Linear filters](https://linear.app/docs/filters) | Filtros compartilháveis por URL e visão focada. |
| [ChurchTools People](https://church.tools/en/people/) | Escopo de gestão, permissões e rastreabilidade; campos customizados e exportação ficam futuros. |
| [Eklesia Gestão](https://eklesia.com.br/gestao/) | Membros, visitantes e congregações como contexto operacional brasileiro; nenhuma UI foi copiada. |
| [Tithely People](https://support.tithe.ly/hc/en-us/articles/30544758823959-Getting-Started-With-People) | Perfil e ações da pessoa; ações em massa não entraram sem contrato de autorização. |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Rótulos, teclado, foco, reflow e contraste são critérios de revisão, sem declaração de conformidade integral. |
| [Supabase `range`](https://supabase.com/docs/reference/javascript/range) e [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) | Paginação com ordem estável e isolamento de linhas por política. |
| [ANPD, perguntas frequentes](https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes) | Dados de religião e direitos do titular exigem governança própria; consentimento não é presumido. |

## Funcionalidades avaliadas para depois

| Capacidade | Valor / esforço | Dependência e risco |
| --- | --- | --- |
| Importação CSV/Excel | Alto / alto | Preview, mapeamento, dedupe revisável, rollback, limites de arquivo, auditoria e base legal. |
| Exportação | Alto / médio | Autorização por finalidade, minimização, trilha de acesso, retenção do arquivo e direitos do titular. |
| Tags e segmentação | Médio / médio | Esquema e RLS por organização, regras de uso e consentimento para públicos de comunicação. |
| Famílias | Médio / alto | Modelo de relações, menores e responsáveis; grupo familiar atual é insuficiente para exposição geral. |
| Campos personalizados | Médio / alto | Tipos, governança de dado sensível, migração, RLS e formulário dinâmico. |
| Ações em massa | Médio / alto | Permissão, preview, confirmação, idempotência, auditoria e reversão. |
| Visualizações personalizadas | Médio / médio | Contrato de filtros salvos por usuário/organização e manutenção de permissão. |
| Busca global | Médio / alto | Índice, autorização por tipo de registro, prevenção de enumeração e performance medida. |

Nenhuma dessas capacidades foi simulada nesta fase. Próxima fase recomendada: decidir governança de retenção/consentimento e autorização por campo antes de importação e comunicação em escala.

## Skills e referências internas

Skills aplicadas: `koinon-design-system`, `koinon-architecture`, `koinon-security`, `koinon-quality-assurance`, `vercel-react-best-practices` e `supabase-postgres-best-practices`. Foram revisados `DESIGN.md`, `UX-CONTRACT.md`, `docs/product/product-audit.md`, `product-roadmap.md`, `docs/design/design-system-v2-spec.md`, jornadas de usuário, ADR 0013 e as implementações 02/03. O guia do Next.js 16 instalado para páginas e Server Actions foi consultado antes das alterações.

## Evidências e testes

O diretório exclusivo `docs/evidence/product-evolution-04/` reúne capturas sintéticas autenticadas da listagem, perfil, cadastro, filtros, vazio e restrito em 1920×1080, 1366×768, 768×1024, 390×844 e reflow de 320 px quando aplicável. As capturas antigas permanecem intactas.

| Checagem | Resultado |
| --- | --- |
| Lint, TypeScript, build Next.js | Passaram localmente. |
| Vitest | Testes de filtros passaram; suíte completa local não iniciou Flask por falta de dependências Python. Aguardando CI. |
| Playwright autenticado, SQL isolado, integração e infraestrutura | Aguardando CI. |
| Teclado, foco, reflow e contraste | Aguardando revisão das capturas/testes. |

**Limites:** nenhuma medição real das metas de tempo, auditoria integral com leitor de tela, teste de carga, análise de performance em base grande ou decisão jurídica de retenção foi realizada. Sem deploy, merge, migration remota ou alteração de serviço externo.
