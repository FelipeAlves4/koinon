# AUTH-01B.2 · Provisionamento e vínculo seguro de identidades

Estado em 2026-12-08: **implementado para validação em stack descartável. Firebase operacional continua desativado.** Nenhum issuer Firebase é habilitado por migration ou seed. Nada foi aplicado em ambiente remoto. Mocks e claims SQL injetadas **não** constituem homologação Firebase real (AUTH-01C).

## Implementação

| Camada | Arquivo | O que faz |
| --- | --- | --- |
| Banco | `supabase/migrations/20261208190000_auth_01b2_identity_broker.sql` | Papel `koinon_identity_broker` (NOLOGIN, sem BYPASSRLS), schema dedicado com 6 funções `SECURITY DEFINER` com `search_path=''`, tabelas privadas `identity_link_challenges` e `identity_audit_events` (append-only) e triggers que cancelam desafios quando a identidade ou o link deixa de estar ativo |
| Domínio | `backend/app/domain/identity.py` | Provas verificadas (`FirebaseProof`, `SupabaseProof`) e portas `IdentityRegistry` e `FirebaseAccountAdmin` |
| Aplicação | `backend/app/application/identity.py` | `IdentityService`: recência, revogação, desafio, claim e mapeamento de erros |
| Infra | `backend/app/infrastructure/identity.py` | Adapter psycopg que só chama o schema do broker e recusa login superuser, BYPASSRLS ou membro de `service_role`/`postgres`/`supabase_admin`. `UnavailableFirebaseAccountAdmin` falha fechado |
| Validação | `backend/app/infrastructure/auth.py` | `validate_for_provisioning`: mesmas checagens criptográficas. A claim `role` pode faltar no primeiro login, mas, se vier, precisa ser `authenticated`. Contas Firebase anônimas são recusadas |
| HTTP | `backend/app/presentation/identity.py` | `POST /api/v1/identity/firebase/provision`, `/identity/links/firebase/challenge`, `/confirm` e `/unlink` |
| Operador | `backend/app/presentation/identity_cli.py` | `flask identity revoke-firebase` e `flask identity deactivate` (sem rota HTTP) |

Ligação: o serviço só é instanciado com `FIREBASE_AUTH_ENABLED=true`, `FIREBASE_PROJECT_ID`, Supabase configurado e `KOINON_IDENTITY_BROKER_DATABASE_URL`. Fora disso, as rotas respondem 404. Mesmo ligado, o Admin Firebase padrão é indisponível, então todo fluxo responde 503 até AUTH-01C entregar o adapter real.

## Fluxos

1. **Provisionamento**: ID token Firebase verificado (assinatura, `iss`, `aud`, `exp`, `auth_time` de no máximo 10 min, conta não anônima). O Admin confirma que a conta não está desabilitada e que `auth_time` é posterior a `tokensValidAfter` (equivalente a `checkRevoked`). O broker serializa por `(issuer, subject)` com lock consultivo e cria um UUID aleatório **sem membership**. Chamadas repetidas retornam `existing`. Link desativado ou identidade inativa retorna `inactive` e nunca é reativado. Só depois do commit o backend define a claim fixa `role: authenticated`, e o cliente força a renovação do ID token.
2. **Desafio de vínculo**: exige sessão Supabase verificada (papel `authenticated`, não anônima, `sub` e `session_id` UUID, login recente pelo `amr`) e ID token Firebase recente. O nonce de 32 bytes vai só ao cliente. O banco guarda o SHA-256 do nonce e do `session_id`. TTL de 5 min, um desafio pendente por identidade e no máximo 5 por hora.
3. **Confirmação**: exige `confirm: true`, os dois tokens de novo, o mesmo `session_id` e as mesmas contas. É uso único (`consumed`). Outra sessão ou conta é negada sem queimar o desafio; nonce errado na sessão vinculada o queima; desafio expirado é fechado. Conflitos são reavaliados sob lock.
4. **Desvínculo**: sessão Supabase recente. O link Supabase continua ativo, então nunca remove o último método. Remove a claim e revoga os refresh tokens Firebase.
5. **Revogação e desativação** (operador): desabilita o link e desativa a identidade se não restar método ativo. Os comandos são idempotentes para repetir a revogação Firebase quando ela falhar.

## Decisões

- **Sem `service_role`**: o backend usa um login criado pelo operador, membro apenas de `koinon_identity_broker`, que só tem `USAGE` no schema do broker e `EXECUTE` nas 6 funções. Ele não lê `koinon_private` nem tabelas públicas. O adapter verifica isso a cada conexão.
- **Sem merge**: um subject Firebase já provisionado sozinho não pode ser vinculado a uma conta Supabase (`conflict`). Mesclar identidades exige recuperação manual futura.
- **Sem e-mail e sem UUID do cliente**: a identidade vem do `sub` verificado. Corpos JSON com campos extras são recusados (400).
- **Issuer Firebase**: precisa existir em `identity_issuers` (configurado por operador, com audiência igual ao project id), mas pode e deve continuar `enabled=false` até AUTH-01C. Habilitar o issuer é o que dá acesso à Data API.
- **CSRF**: nenhum cookie é lido. `Content-Type: application/json` é obrigatório (força preflight), um `Origin` presente precisa estar em `KOINON_CORS_ALLOWED_ORIGINS` e o desafio fica vinculado à sessão. Respostas usam `Cache-Control: no-store`.
- **Auditoria**: `identity_audit_events` registra evento, resultado, motivo, identidade, issuer, SHA-256 do subject, `request_id` e o login do banco. Nunca registra tokens, nonces ou e-mail. O log Flask registra só evento e resultado.

## Testes

| Escopo | Comando | Resultado |
| --- | --- | --- |
| Unidade e HTTP (tokens RSA sintéticos, fakes) | `pytest -c backend/pyproject.toml backend/tests` (Python 3.14 local) | 63 aprovados, 4 de integração pulados (sem stack local) |
| Lint e tipos | `ruff check backend`, `mypy --config-file backend/pyproject.toml backend/app` | aprovados |
| SQL (privilégios, fluxos, isolamento entre 2 organizações, expiração, replay, ciclo de vida, regressão Supabase) | `supabase/tests/auth_01b2_identity.sql` no job `auth-stack-smoke` | só no CI (sem Docker local) |
| Integração real (adapter psycopg, login de menor privilégio, corridas de provisionamento, confirmação e takeover) | `backend/tests/test_identity_broker_integration.py` no `auth-stack-smoke` | só no CI |

Casos cobertos: tokens inválidos (assinatura, `iss`, `aud`, expirado, `role` indevida, anônimo, sem `auth_time`), autenticação antiga, conta desabilitada, sessão revogada, identidade desativada, conflitos, merge recusado, e-mail igual sem efeito, replay, vínculo a outra sessão, identidade ou conta, nonce errado, expiração, limite de taxa, concorrência, ausência de membership ou administração automática, isolamento entre organizações, regressão de sessão Supabase, auditoria sem segredos e append-only, CSRF e formato da requisição, logs sem tokens, falha fechada do Admin.

## Riscos e limitações

- **Adapter Firebase Admin real ausente**: claims, `tokensValidAfter` e revogação usam uma porta testada só com fake. AUTH-01C precisa de um adapter revisado (Admin SDK ou Identity Toolkit), com credencial de escopo mínimo e cerimônia de chaves.
- **Login do broker**: o operador cria o login, a senha e o grant em cada ambiente. A migration não cria login.
- **Lock**: a migration só cria objetos novos e adiciona triggers em `identities` e `identity_links` (sem reescrita de tabela).
- **Rate limit** existe apenas por identidade no desafio. Limites por IP e no provisionamento ficam para o gateway ou para AUTH-01B.3.
- **Retenção da auditoria**: a tabela é append-only; um expurgo futuro exige migration e política próprias.
- Sessões Next.js/Flask/Connect com Firebase, Storage e Realtime continuam fora (AUTH-01B.3 e AUTH-01C).
