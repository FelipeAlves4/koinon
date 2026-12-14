# SALMO23 · Member Experience 04 — Escritura diária

**Branch:** `feature/member-daily-scripture`, criada de `origin/main` em `23fbc9f`. **Escopo:** P0 da Escritura diária e preparação de catálogo/favoritos P1. Não houve merge, deploy ou migration remota.

## Fonte e licenciamento

Foi analisado o repositório público [Bible Edge](https://github.com/rribeiro1/bible-edge), declarado como API NVI. Ele modela testamentos, livros e versículos; mantém capítulos e tradução junto às linhas de versículo. O README lista `GET /books`, capítulos por livro, versículos por capítulo e consulta/navegação de versículo por ID. `package.json` declara Fastify, Prisma/PostgreSQL, Zod, Day.js e ISC. As rotas não configuram autenticação, os acessos Prisma usam IDs diretos e o schema não declara índices compostos para consulta de referência. O tratamento de erro oculta detalhes fora de desenvolvimento.

O repositório não contém arquivo de licença separado para os textos; `ISC` em `package.json` se refere ao projeto de software e não comprova direitos comerciais sobre a NVI. `seed/data.sql` insere dois testamentos, 66 livros e 31.062 linhas de texto NVI. `npm audit --omit=dev` na cópia temporária reportou oito advisories runtime (dois moderados, quatro altos e dois críticos), incluindo alertas em `@fastify/jwt`/`fast-jwt`, Fastify, `fast-uri`, Zod, `ajv`, `bn.js` e `find-my-way`. Não tentei corrigir ou iniciar o serviço de referência. **Nenhum código, texto, seed ou dado derivado do Bible Edge foi copiado ou importado.** O Salmo23 não chama a API externa por acesso de membro.

## Implementação e arquitetura

- `ScriptureProvider` define contratos para versículo diário e consulta de referência. `SupabaseScriptureProvider` consulta o PostgreSQL existente com a sessão SSR do usuário e RLS; a seleção diária usa hash estável da data de São Paulo e uma ordenação indexada por tradução/livro/capítulo/versículo.
- A flag server-side `MEMBER_DAILY_SCRIPTURE_ENABLED` exige também `SCRIPTURE_TRANSLATION_CODE`; sem ambos, o card informa que a leitura está em preparação. Falha de provider mostra indisponibilidade, sem texto substituto inventado. O conteúdo é texto puro.
- O cache em memória compartilha apenas a resposta pública da combinação tradução/data por até 26 horas, com limite de 64 chaves. Não inclui usuário, igreja, sessão ou credenciais. É local ao processo; múltiplas instâncias serverless podem consultar uma vez cada. Nenhum serviço novo foi adicionado.
- A migration prepara traduções com metadados de licença e bloqueia ativação sem revisão comercial registrada; livros, capítulos, versículos e índice composto; favoritos por identidade canônica e igreja, sob RLS de membro ativo. A migration não semeia livros, traduções nem textos.
- A interface autenticada mantém a saudação atual e inclui card verde profundo/dourado, referência, nome da tradução, compartilhamento nativo com fallback para cópia e estado sem fonte. A prévia de desenvolvimento usa texto expressamente sintético e não acessível fora de `next dev`.

## Limites desta etapa

Nenhuma tradução está aprovada/configurada e a flag permanece desligada por padrão. Antes de habilitar, registrar a licença e escopo comercial da tradução, inserir/importar seu conteúdo por procedimento autorizado, conferir integridade e indexação e definir as variáveis server-side. A navegação de testamentos/livros/capítulos, interface de busca e controles de favoritos ficam para a próxima etapa; o contrato de consulta e o armazenamento estão preparados, mas ainda não há UI de Bíblia digital.

O Flask não foi alterado: o catálogo usa a sessão/RLS do Supabase através do Next.js existente, sem justificativa para outro serviço permanente. A documentação do Next.js 16.4.6 consultada recomenda autorização antes do acesso e DTOs mínimos no servidor; a rota chama o provider somente depois de validar o contexto de membro.

## Verificação

Vitest cobre data de São Paulo, mudança de data, cache, parser/contrato de referência, erro do provider, flag e invariantes estáticos da migration. SQL descartável cobre conteúdo aprovado/inativo e isolamento de favoritos entre duas identidades; o job `auth-stack-smoke` executará essa prova, pois Docker/Supabase CLI não estão disponíveis neste host. Playwright de desenvolvimento cobre card sintético, cópia, ações visíveis, estados sem fonte e reflow em 320, 390, 768 e 1280 px. As capturas mobile mostram o card isolado (barra inferior ocultada somente na captura); a desktop mostra a composição da página. CI executa também regressões ME 01–03 existentes. Nenhuma screenshot existente foi substituída.

## Infraestrutura, banco e licença

Infraestrutura permanente adicionada: **nenhuma**. Migration local versionada: `20261223130000_scripture_catalog.sql`; ainda não aplicada em ambiente remoto. A DDL adiciona tabelas pequenas e um índice; não altera tabelas operacionais existentes. Lock esperado é breve durante a criação das tabelas/índice vazios, sem varredura de conteúdo. Após o PR acionar um check de preview automático, `vercel.json` desativa builds/deploys desta branch; a configuração de produção/main não foi alterada.

**Licenciamento NVI:** não comprovado. Uso comercial não habilitado. Aprovação documental da fonte é pré-requisito explícito.
