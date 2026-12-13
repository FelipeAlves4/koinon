# Contrato de autenticação e autorização · AUTH-01

Status em 2026-12-08: **AUTH-01A, B.1, B.2 e B.3 implementadas localmente; Firebase desativado por padrão, sem homologação real**. Provisionamento e vínculo: [AUTH-01B.2](../../design/auth-01b2-implementation.md).

| Camada | Estado atual | Contrato de AUTH-01B/01C |
| --- | --- | --- |
| Browser | Supabase Auth SSR; Firebase Client SDK experimental atrás de duas flags | ID token Firebase por cliente Supabase separado com `accessToken`; nunca misturar métodos de Auth dos dois clientes |
| Next.js Proxy | `getUser()` Supabase protege `/area` e `/platform` | Validar sessão Firebase server-side antes de aceitar rota; Proxy só faz triagem, servidor/RLS autorizam |
| Next.js servidor | `getPilotSession`, `getAreaContext`, `requirePlatformAdministrator` consultam UUID Supabase | Resolver UUID canônico, membership ativa, organização ativa e papel para cada leitura/escrita |
| Data API | JWT Supabase e RLS | Third-Party Auth recebe **Firebase ID token** com `role: authenticated`; issuer/audience e link ativo restringem acesso |
| Flask/Connect | BFF encaminha access token Supabase; JWKS e RLS/membership validam | Verificar o provedor do token, resolver UUID interno e consultar com JWT do usuário; nunca aceitar ID do cliente como prova |

## Tela comercial de entrada (AUTH hotfix 01)

- `/login` tem um único formulário de e-mail e senha, processado por `signInWithPassword` no Server Action e sessão SSR do Supabase. Cadastro e recuperação também permanecem no Supabase.
- Google aparece como ação separada somente quando as duas flags Firebase estão ligadas e `google` está listado em `NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS`. O popup Firebase troca o ID token por uma sessão verificada e identidade canônica pelo fluxo já existente; não tenta outro provedor após falha.
- A entrada comercial não mostra login/cadastro por senha do Firebase, Facebook ou formulários paralelos. Contas Supabase preservam seus UUIDs; contas Firebase precisam do vínculo explícito auditado com a identidade canônica para herdar autorização. E-mail nunca é chave de associação.
- O uso do fluxo Google Firebase preserva a regra sem vínculo automático por e-mail. Evita-se `supabase.auth.signInWithOAuth` nesta tela porque o Supabase documenta associação automática de identidades OAuth com mesmo e-mail ([Identity Linking](https://supabase.com/docs/guides/auth/auth-identity-linking)).
- O callback de confirmação/recuperação do Supabase encerra cookies Firebase residuais para impedir que uma sessão antiga prevaleça sobre a nova.

As flags versionadas em `.env.example` e nos exemplos de deploy ficam `false`. Os valores efetivos de produção não estão versionados e não foram consultados nesta tarefa; a presença de uma flag no host não é inferida pelo código.

## Ciclo de sessão alvo

Implementado em [AUTH-01B.3](../../design/auth-01b3-implementation.md). O cookie `HttpOnly` guarda o **ID token** Firebase (não um session cookie Firebase), pelo tempo de vida do token; o SDK do navegador renova e o servidor nunca recebe refresh token. Flask verifica conta e revogação; o UUID canônico vem de `public.current_identity_id()` com o token do usuário. Logout revoga os refresh tokens. A Data API direta aceita um token já emitido até o `exp`, salvo se o link no registro for desativado.

## Regras invariantes

1. `(provider, issuer, subject)` identifica a conta externa; e-mail não identifica nem vincula contas.
2. `role: authenticated` nunca equivale a gestor, colaborador ou administrador da plataforma.
3. RLS, membership ativa, organização ativa e permissão por recurso são condições cumulativas. IDs de pessoa/organização enviados pelo cliente são apenas candidatos.
4. Um subject desconhecido, desativado, de projeto diferente ou sem claim exigida recebe acesso negado.
5. Toda associação, desativação e revogação deve gerar auditoria sem registrar token ou credencial.
6. A claim `role: authenticated` só é definida pelo backend, depois de o registro confirmar um link ativo, e é removida no desvínculo, na revogação ou na desativação.
