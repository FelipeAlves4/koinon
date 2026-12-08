# AUTH-01B · Integração de identidade

Estado em 2026-12-08: **B.1 implementada para validação em stack descartável; Firebase operacional permanece desativado**. B.2 (provisionamento/vínculo) e B.3 (sessões/aplicação) dependem de cerimônia criptográfica e testes reais em AUTH-01C. Claims SQL injetadas nos testes não são autenticação real.

## Ordem e matriz de migração

| Dependência | Uso atual | Tratamento B.1 | Evidência |
| --- | --- | --- | --- |
| `auth.users` no registro privado | origem do UUID Supabase | inserção sem conflito silencioso; exclusão desabilita link e desativa identidade sem outro vínculo | `auth_01a_identity.sql`, `auth_01b1_identity.sql` |
| `auth.uid()` em 37 funções privadas | autor, responsável, isolamento, auditoria, Connect e telemetria | inventário fechado e contagem por função; chamada ao resolvedor canônico | migration de autorização; auth-stack-smoke |
| `auth.uid()` em seis políticas públicas | leitura própria e Connect | políticas explícitas com UUID canônico e condições de membership existentes | migration de autorização; Playwright Supabase |
| `auth.jwt()` | papel, anonimato, issuer e audience | resolvedor exige emissor exato habilitado, audiência, papel, vínculo e identidade ativos | testes SQL de negação |
| 21 FKs de `auth.users` | memberships, administradores, pessoas, Care, Connect, Flow, auditoria | migração de lista fechada para `identities`; `ON DELETE`/`ON UPDATE` preservados, validação imediata | catálogo no teste B.1 |
| `auth.users` em `assign_membership` | validação de alvo | exige identidade canônica ativa; segue exigindo administrador e proíbe autoatribuição | migration de autorização; regressão de administração |
| Next `getUser`/`getClaims` e cookies Supabase | sessão e workspace SSR | mantidos para Supabase; acesso Firebase ao workspace bloqueado | Playwright existente |
| Flask JWT, BFF e Connect | validação Firebase experimental e operações sob sessão Supabase | nenhum cabeçalho de identidade do navegador concede UUID; operações só usam resolvedor após Auth gateway | testes Flask e CI existentes |
| Storage e Realtime | sem política de identidade operacional nesta etapa | não habilitar Firebase nessas superfícies antes de inventário e políticas restritivas testadas | gate AUTH-01C |

As migrations são executadas na ordem: ciclo de vida/resolvedor, FKs, autorização. A FK usa `DROP/ADD` com lock `ACCESS EXCLUSIVE` por tabela e `VALIDATE` na mesma transação; avaliar duração e janela em réplica descartável antes de qualquer aplicação hospedada. Uma falha aborta a transação da migration. Não editar migrations antigas. Reversão após aplicação exige migration nova: desabilitar issuer Firebase, verificar ausência de UUIDs exclusivamente Firebase nas tabelas operacionais, restaurar as funções/políticas antigas e somente então reconstruir FKs para `auth.users`. Se houver histórico Firebase, não é possível restaurar a FK antiga sem preservar ou migrar esses registros.

## Emissores e autorização

O arquivo `supabase/seed.sql` configura **apenas** o issuer local exato `http://127.0.0.1:54321/auth/v1` para o CLI. Em banco hospedado, um operador autorizado deve inserir issuer/audience reais, específicos do ambiente, em `koinon_private.identity_issuers`, após conferir o token emitido; a tabela privada e sua auditoria não têm grants de cliente. Nunca copiar o seed local para produção. Firebase não recebe issuer habilitado por migration ou seed. O gateway Supabase Third-Party Auth precisa verificar assinatura/claims antes de Postgres receber o JWT; o resolvedor SQL por si só não autentica tokens.

| Token | Identidade resolvida | Acesso operacional |
| --- | --- | --- |
| Supabase válido, link e identidade ativos | UUID original | somente com membership ativa, organização ativa e papel exigido |
| Firebase válido, issuer exato habilitado, link e identidade ativos | UUID interno | mesmas políticas, após AUTH-01C habilitar gateway e fluxo |
| Sem vínculo, desativado, issuer/audience errado ou anônimo | nenhuma | negado |
| Administrador de plataforma | UUID canônico | somente APIs administrativas previstas; sem acesso pastoral por esse papel |

O cadastro Firebase futuro cria UUID interno sem membership. O vínculo futuro requer sessão existente válida, ID token Firebase recente verificado pelo Admin SDK, confirmação explícita, checagem de conflito sob transação e trilha de auditoria. E-mail coincidente não é prova. Desvincular o último método ativo exige recuperação segura. B.2 implementa esses fluxos atrás de flags desativadas: ver [AUTH-01B.2](auth-01b2-implementation.md).

## Contrato de sessão e bloqueio

O workspace SSR continua com cookies e sessão Supabase Auth. Um Firebase session cookie não é ID token para a Data API. Para Firebase, o cliente teria de renovar um ID token e entregá-lo ao cliente Supabase via `accessToken`; o servidor precisaria de um mecanismo seguro de atualização e revalidação em reload, BFF, Flask e Connect. Esse ciclo ainda não está implementado, portanto `FIREBASE_AUTH_ENABLED`, `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED` e Third-Party Firebase Auth seguem desativados. Não existe fallback para UUID informado pelo cliente, refresh token Supabase fabricado ou `service_role` para consultas operacionais.

## Homologação AUTH-01C

Em stack descartável: confirmar Project ID Firebase real, claims `role: authenticated` emitidas apenas por backend confiável, gateway Supabase com issuer/audience exatos, JWT assinado real, conta nova e vínculo com prova dupla; testar revogação, replay, concorrência, CSRF, reload, renovação e logout. Repetir gestor, colaborador, administrador, sem membership, organização suspensa e duas organizações em RLS direto, RPC, Next, Flask e Connect. Inspecionar grants, funções `SECURITY DEFINER`, advisors, Storage e Realtime aplicáveis. Só considerar ambiente hospedado após aceite separado, plano de rollback e custos.
