# Salmo23 · módulo financeiro — especificação para aprovação

**Estado:** escopo e decisões aprovados pelo responsável; implementação em branches isoladas A–E, sem ativação ou acesso a dados financeiros reais. Base auditada: `main` em `69bdf12` (2026-12-21). Este módulo deve entregar valor mesmo com WhatsApp desabilitado.

## Objetivo e limites do MVP

O gestor e pessoas autorizadas na tesouraria registram receitas e despesas, classificam dízimos, ofertas e doações, consultam resultados mensais e anuais, filtram o histórico e exportam CSV. A igreja configura uma chave Pix e instruções opcionais; o membro vê apenas essas informações e pode copiar a chave. O Pix é uma instrução para transferência externa: o Salmo23 **não recebe, confirma nem concilia pagamentos**. O registro de uma contribuição pelo tesoureiro é manual. O resultado do período (receitas menos despesas) não é apresentado como saldo bancário ou contábil.

Fora do MVP: integração bancária, processamento de pagamento, conciliação, recibo fiscal, contabilidade de partidas dobradas, metas/campanhas de arrecadação, lançamento pelo membro e comunicação automatizada. Nenhum worker ou configuração de WhatsApp participa do fluxo.

## Arquitetura e fronteiras

```mermaid
flowchart LR
  Gestor[Gestor ou tesoureiro] --> Next[Next.js: páginas e Server Actions]
  Membro[Membro] --> Next
  Next --> Auth[Sessão e autorização no servidor]
  Auth --> DB[Supabase PostgreSQL + RLS + RPCs]
  DB --> Interno[Registros e auditoria: somente equipe financeira]
  DB --> Publico[Projeção: chave Pix e instruções para membro]
```

O padrão existente é sessão SSR em `src/lib/pilot-auth.ts`, organização ativa resolvida em `src/lib/area-data.ts`, contexto do membro via `my_member_churches` em `src/lib/member-community.ts` e escrita operacional por RPCs com RLS. `docs/ARCHITECTURE.md` descreve uma demonstração antiga; `docs/architecture/README.md` e as migrations descrevem a trilha Supabase atual. A identidade canônica e a checagem de vínculo devem seguir o resolvedor privado vigente no momento da implementação, conforme ADR 0015. Não usar `auth.uid()` isoladamente nem `service_role` nas consultas operacionais. `organization_id` vindo de URL/formulário é candidato e precisa de revalidação em toda leitura, exportação e mutação.

## Permissões propostas

`organization_memberships.role` continua representando acesso pastoral/operacional. O acesso financeiro usa uma tabela própria `finance_access` por `(organization_id, identity_id)`, com estado ativo e papel `administrador_financeiro`, `tesoureiro` ou `leitor_financeiro`. A presença de `gestor` não abre lançamentos automaticamente. Um gestor ativo habilita o módulo e recebe a primeira concessão de `administrador_financeiro` numa operação transacional auditada sob lock da organização; tentativas concorrentes devem produzir uma única ativação. Depois, um administrador financeiro com vínculo ativo concede ou revoga acessos. Revogar o último administrador é proibido. Se o último administrador perder o vínculo ou acesso, a recuperação exige pedido de gestor ativo e aprovação de outro gestor ativo independente; quando não houver outro, dois administradores distintos da plataforma aprovam após verificação humana da autoridade sobre a igreja, com referência de evidência sem dados sensíveis. Nenhum administrador da plataforma recebe leitura financeira pela recuperação.

| Capacidade | Admin. financeiro | Tesoureiro | Leitor | Membro |
| --- | --- | --- | --- | --- |
| Ver resumo e lançamentos | Sim | Sim | Sim | Não |
| Exportar dados sem identificação | Sim | Sim | Conforme concessão de leitura | Não |
| Exportar dados nominais, com finalidade auditada | Sim | Não | Não | Não |
| Criar lançamento/correção | Sim | Sim | Não | Não |
| Gerir categorias | Sim | Sim | Não | Não |
| Configurar, publicar ou retirar Pix | Sim | Não | Não | Não |
| Conceder/revogar acesso | Sim | Não | Não | Não |
| Ver chave Pix publicada e instruções | Sim | Sim | Sim | Sim, na própria igreja |

Revogação deve surtir efeito na próxima consulta/RPC, sem depender de cache de papel no navegador. Administrador global da plataforma não recebe acesso financeiro por padrão. UI oculta ações vedadas, mas servidor e banco decidem.

## Modelo de dados proposto

Todas as tabelas têm `organization_id`; FKs entre registros operacionais são compostas por `(organization_id, id)`. UUID identifica linhas, sem significado financeiro. Índices começam pelo tenant. `created_by`/`actor_identity_id` apontam para a identidade canônica atual.

| Tabela | Campos e regras principais |
| --- | --- |
| `finance_access` | PK `(organization_id, identity_id)`; papel, `active`, quem concedeu, datas. Auditoria de concessão/revogação. |
| `finance_categories` | `id`, `organization_id`, `kind` (`receita`/`despesa`), nome único por tipo e organização, `active`. Categorias iniciais de receita: dízimo, oferta, doação, outra; de despesa: administrativa, pastoral, manutenção, outra. Arquivar preserva histórico. |
| `finance_entries` | `id`, `organization_id`, `kind`, `category_id`, `amount_cents BIGINT` positivo, `currency='BRL'`, `occurred_on DATE`, descrição limitada, `contributor_person_id` opcional somente para receitas, `status` (`lançado`/`anulado`), `created_at`, `created_by`, `voided_at`, `voided_by`, `correction_of_id` opcional. `CHECK amount_cents > 0` e limite operacional documentado; categoria e pessoa com FK composta ao mesmo tenant. |
| `finance_entry_events` | Trilha somente de inserção: lançamento, anulação e correção, ator, instante, motivo e snapshot mínimo antes/depois. Sem `UPDATE`/`DELETE` para usuário autenticado. Trigger ou RPC transacional garante evento junto da mudança. |
| `finance_settings` | Uma linha por organização: chave Pix, tipo (`cpf`, `cnpj`, `email`, `telefone`, `aleatoria`), instruções opcionais, `published`, atualização/ator. Histórico de alteração em `finance_settings_events`. Só a projeção publicada é visível ao membro. |

`amount_cents` é inteiro no banco e string/`bigint` no servidor; entrada decimal em pt-BR é convertida para centavos por parser de dígitos, sem `Number` ou ponto flutuante. Totais usam `SUM(bigint)`/`numeric` no PostgreSQL e são serializados como string decimal. Moeda BRL única no MVP. Ex.: `R$ 1.234,56` → `123456` centavos. Não aceitar valores negativos, mais de duas casas, notação científica, separadores ambíguos ou overflow.

Correção não apaga histórico: uma RPC anula o lançamento original com motivo obrigatório e cria o substituto vinculado na mesma transação. Somatórios consideram apenas `status='lançado'`; a UI indica a cadeia de correções. Contribuinte é opcional e, quando informado, referencia pessoa da mesma organização. Dízimo/oferta/doação são categorias de receita, não um cadastro paralelo. Nenhum lançamento individual aparece na área do membro, inclusive os associados à própria pessoa, neste MVP.

## Contratos de servidor e RLS

- Tabelas internas: RLS habilitada, `anon` sem acesso, `authenticated` somente com `finance_access` ativo **e** membership ativo na mesma organização. Políticas por capacidade: leitura; escrita via RPCs restritas. Evitar `GRANT` de escrita direta nas tabelas de lançamento/auditoria.
- RPCs propostas: `finance_create_entry`, `finance_correct_entry`, `finance_save_category`, `finance_save_settings`, `finance_set_access`. `SECURITY DEFINER` apenas quando necessário, `search_path=''`, entradas validadas, checagem de identidade, tenant, papel, FKs compostas e auditoria transacional. Erros não retornam dados de outra igreja.
- Resumo/relatórios: query ou RPC de leitura com papel financeiro, período fechado `[início, fim)` em `DATE`, categorias/tipo opcionais, paginação ordenada por `(occurred_on, id)`. Exportação CSV é gerada no servidor após a mesma autorização e mesmos filtros, com limite de linhas e proteção contra fórmula de planilha em células textuais.
- Membro: `member_contribution_info(organization_id)` confere vínculo de membro ativo e retorna **somente** chave Pix publicada, tipo, instruções e nome público da igreja. Sem `SELECT` do membro em `finance_entries`, `finance_categories`, `finance_access`, auditoria ou settings internos. Resposta `no-store` e sem chave quando não publicada.
- Settings Pix: somente administrador financeiro pode validar, salvar, publicar ou retirar; validar formato por tipo, comprimento e instruções; preferir chave institucional e avisar que CPF/telefone pessoais podem expor dados. Mudanças são auditadas. Cópia usa Clipboard API com fallback instrutivo; mensagem diz apenas que a chave foi copiada, nunca que houve contribuição.

## Interfaces e estados

| Rota proposta | Conteúdo e ação |
| --- | --- |
| `/area/financeiro` | Resumo do mês com receitas, despesas e resultado; comparação anual por mês; tabela textual acessível junto de eventual gráfico. Escopo e período claros. |
| `/area/financeiro/lancamentos` | Histórico paginado, filtros por data/tipo/categoria, busca textual limitada; criar, ver detalhes e corrigir conforme papel; exportar o conjunto filtrado. |
| `/area/financeiro/categorias` | Criar e arquivar categorias, sem excluir as usadas. |
| `/area/financeiro/configuracoes` | Chave Pix, instruções, prévia para membro e publicar/retirar; gestão de acessos em seção separada para administrador financeiro. |
| `/comunidade/contribuicoes` | Nome da igreja, chave Pix publicada, copiar chave e instruções opcionais. Sem histórico, valores ou dados de outros contribuidores. |

Visual: preservar Deep/Emerald/Ivory e padrões do Salmo23, sem transformar o painel em ERP genérico. Valores alinhados à direita com numerais tabulares; receita/despesa sempre rotuladas por texto, além da cor. Formulários com label persistente, erro junto ao campo, confirmação clara para anular/corrigir, foco visível e avisos em `role=status`/`alert`. Usar `Dialog` Radix para confirmação; selects e datas nativos onde o contrato atual pedir. Em 320–430 px, resumo empilha sem cortar números, filtros ficam em coluna e histórico vira lista com rótulos; exportação e correção continuam acessíveis. Vazio, carregamento, indisponibilidade de dados e ausência de Pix têm mensagens próprias. Nenhum gráfico sem tabela equivalente.

## Plano de implementação e critérios de aceite

1. **Decisão de produto e segurança:** aprovar papéis, bootstrap de acesso, semântica de correção, visibilidade do Pix e limites de exportação. Registrar ADR financeiro e modelo de ameaça simples.
2. **Base de dados isolada:** migration aditiva com tabelas, constraints, FKs compostas, índices, RLS, grants mínimos, RPCs e auditoria; sem tocar migrations/worker Evolution. Testes SQL com duas organizações e identidades, papéis, revogação, membro e tentativas de referência cruzada.
3. **Servidor e domínio:** parser/formatação de centavos, autorização por operação, criação/correção, consultas agregadas, paginação e CSV. Testes Vitest de centavos, datas, totais, correção, filtros e células de CSV; integração com Supabase descartável.
4. **Gestor/tesouraria:** resumo, lançamentos, categorias, configurações e permissões. E2E com dados sintéticos, teclado/foco, estados e 320/390/768/1280 px; checar ausência de overflow e revisão de contraste.
5. **Membro:** página de contribuições e projeção Pix; E2E com membro de duas igrejas e chave publicada/não publicada. Provar que o payload e a UI não incluem entradas, totais, categorias nem identidade de doadores.
6. **Homologação:** CI verde, revisão das policies e auditoria, migração em ambiente descartável, depois homologação controlada e plano de rollback. Produção apenas após aprovação separada; nenhum deploy/merge faz parte desta especificação.

**Decisões aprovadas:** primeiro acesso por gestor ativo autorizado, transacional e auditado; demais gestores sem acesso automático; tesoureiro sem permissão de Pix; CSV nominal apenas para administrador financeiro, com finalidade e auditoria. A recuperação excepcional de acesso deve passar por revisão de segurança antes da implementação da RPC correspondente.
