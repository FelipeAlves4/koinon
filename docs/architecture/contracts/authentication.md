# Contrato de autenticação e autorização · AUTH-01

Status em 2026-12-08: **AUTH-01A, B.1 e B.2 implementadas localmente; workspace ainda usa Supabase Auth**. Provisionamento e vínculo: [AUTH-01B.2](../../design/auth-01b2-implementation.md).

| Camada | Estado atual | Contrato de AUTH-01B/01C |
| --- | --- | --- |
| Browser | Supabase Auth SSR; Firebase Client SDK experimental atrás de duas flags | ID token Firebase por cliente Supabase separado com `accessToken`; nunca misturar métodos de Auth dos dois clientes |
| Next.js Proxy | `getUser()` Supabase protege `/area` e `/platform` | Validar sessão Firebase server-side antes de aceitar rota; Proxy só faz triagem, servidor/RLS autorizam |
| Next.js servidor | `getPilotSession`, `getAreaContext`, `requirePlatformAdministrator` consultam UUID Supabase | Resolver UUID canônico, membership ativa, organização ativa e papel para cada leitura/escrita |
| Data API | JWT Supabase e RLS | Third-Party Auth recebe **Firebase ID token** com `role: authenticated`; issuer/audience e link ativo restringem acesso |
| Flask/Connect | BFF encaminha access token Supabase; JWKS e RLS/membership validam | Verificar o provedor do token, resolver UUID interno e consultar com JWT do usuário; nunca aceitar ID do cliente como prova |

## Ciclo de sessão alvo

O login Firebase verifica o ID token no servidor e resolve vínculo explícito; sem vínculo ou membership, exibe acesso pendente. A renovação usa `getIdToken()` do SDK Firebase, que gerencia sua própria persistência padrão no browser; o código Koinon não salva ID token em LocalStorage. Para SSR, a opção de cookie de sessão Firebase requer endpoint com origem e CSRF válidos, autenticação recente, cookie `HttpOnly`, `Secure`, `SameSite`, expiração curta e verificação de revogação. O cookie de sessão **não** é enviado como Bearer à Data API: o servidor obtém um ID token Firebase apropriado ou usa um fluxo oficialmente compatível. Logout encerra Firebase, limpa cookie e invalida a sessão do lado servidor conforme a política; revogação administrativa deve ser refletida no acesso mesmo antes de expirar o JWT, mediante verificação adequada.

## Regras invariantes

1. `(provider, issuer, subject)` identifica a conta externa; e-mail não identifica nem vincula contas.
2. `role: authenticated` nunca equivale a gestor, colaborador ou administrador da plataforma.
3. RLS, membership ativa, organização ativa e permissão por recurso são condições cumulativas. IDs de pessoa/organização enviados pelo cliente são apenas candidatos.
4. Um subject desconhecido, desativado, de projeto diferente ou sem claim exigida recebe acesso negado.
5. Toda associação, desativação e revogação deve gerar auditoria sem registrar token ou credencial.
6. A claim `role: authenticated` só é definida pelo backend, depois de o registro confirmar um link ativo, e é removida no desvínculo, na revogação ou na desativação.
