# AUTH-01 · Configuração Firebase e Supabase

Data: 2026-12-08. Estado: **01A local, 01B/01C não ativadas**. Não executar os passos remotos sem aprovação específica. O ID `koinon-projeto` consta no repositório, mas o Project ID efetivo ainda precisa ser confirmado no Firebase Console.

Atualização AUTH-01B.1: migrations locais de identidade/FKs/RLS estão preparadas para CI descartável. `supabase/seed.sql` configura apenas o issuer local exato; para banco hospedado seria necessária configuração manual auditada do issuer real antes de ativar. Firebase, Third-Party Auth e flags continuam desativados. Consulte [plano e matriz](../design/auth-01b-implementation.md).

## Ambientes

| Ambiente | Firebase | Supabase | Ativação |
| --- | --- | --- | --- |
| Desenvolvimento local | SDK experimental desativado; Emulator apenas para testes separados | CLI 3.5.0, `supabase/config.toml` com Third-Party Firebase `enabled=false` | Nenhum acesso Firebase ao workspace |
| CI | Tokens/contas sintéticos; sem credenciais Firebase reais | Supabase descartável e SQL 01A após seed | Testa registro/negações; não prova integração real |
| VPS de homologação | Projeto e Admin SDK somente após configuração segura | Third-Party Auth e RLS após 01B | Flags falsas até aceite 01C |
| Produção futura | Não configurada nesta fase | Não configurada nesta fase | Exige nova aprovação e rollback ensaiado |

## Preparação manual para 01B/01C

1. Confirmar no Firebase Console o **Project ID**, domínio autorizado e quais provedores Google, Facebook e e-mail/senha estão de fato habilitados. Apple segue desativado. Não ativar Identity Platform, Blaze ou serviço faturável sem aprovação.
2. Definir no backend confiável a atribuição controlada de `role: authenticated` a usuários autorizados, preservando outras custom claims necessárias. Uma conta recém-criada não recebe membership. Não expor endpoint público genérico de claims.
3. Implementar e testar uma cerimônia de vínculo: sessão Supabase válida + Firebase ID token criptograficamente verificado + confirmação explícita + unicidade e auditoria. Para conta somente Firebase, provisionar UUID novo em operação administrativa restrita. Nunca vincular por e-mail.
4. Aplicar em banco **descartável** a migração completa de FKs, RPCs, funções e RLS de 01B. Configurar emissor/audiência exatos na tabela privada de issuers. Cobrir duas organizações, conta suspensa, link duplicado, UUID parecido com Firebase UID, organização suspensa e acesso cruzado. A migration 01A, isolada, não habilita Firebase operacional.
5. Configurar [Third-Party Auth Firebase](https://supabase.com/docs/guides/auth/third-party/firebase-auth) no Supabase Console em homologação, ou `[auth.third_party.firebase]` no CLI **apenas no stack descartável**. Configurar políticas restritivas de issuer/audience em todas as superfícies expostas, incluindo Storage/Realtime se usados. Confirmar que o Data API aceita o Firebase **ID token**, e que Supabase Auth antigo segue funcionando.
6. Configurar `NEXT_PUBLIC_FIREBASE_*` somente com parâmetros públicos do SDK Web. Credencial administrativa Firebase fica fora do código, imagem, logs e variáveis `NEXT_PUBLIC_`; na VPS, usar arquivo/secret montado e permissões mínimas. `FIREBASE_AUTH_ENABLED` e `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED` permanecem `false` até 01C.
7. Testar login, renovação, reload, logout, expiração, revogação, CSRF e fixation, Flask/Connect e Playwright com contas sintéticas. Só então considerar habilitação gradual em homologação. Nenhum deploy é parte deste documento.

## Custos e limites consultados

Em 2026-12-08, [Firebase pricing](https://firebase.google.com/pricing) informa Spark sem método de pagamento para serviços de Authentication comuns; Phone Auth é cobrado por SMS e Identity Platform possui limites/cobrança próprios. A [tabela Supabase](https://supabase.com/pricing) informa Free com 50.000 MAU e Pro a partir de US$ 25/mês com 100.000 MAU; a [atualização de cotas Third-Party Auth](https://supabase.com/changelog/33959-greatly-increased-third-party-auth-mau-quota-for-free-and-paid-plans) equipara as cotas e indica excedente Pro/Team de US$ 0,00325 por MAU. Verificar preços no momento de ativar; não há previsão de custo adicional comprometida nesta fase.

## Desativação e rollback

Manter duas flags do frontend/backend falsas e Third-Party Auth desativado é a primeira contenção. Desativar issuers Firebase na tabela privada e suspender links/identidades interrompe a resolução futura; revogar refresh tokens Firebase e sessões próprias conforme política. Preservar registro e auditoria para investigação. A migration 01A é aditiva e não troca políticas atuais; não remover tabelas se já houver links ou referências. Fazer rollback de 01B somente por migration revisada e ensaiada em banco descartável. Não aplicar migration remotamente nesta fase.
