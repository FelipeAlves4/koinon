# Hotfix 01 — experiência unificada de autenticação

Branch `hotfix/unified-authentication`, baseada na `main` atual `8d88dee545191a35a48b14e73278e8db1be958f2` (RC2 consolidada). O SHA em produção continua `3cb6d330b6e2ba1e14f3feae1a3bc29118a37461`. Nenhuma alteração foi feita em produção, nos provedores remotos, no schema, em RLS ou em privilégios.

## Arquitetura auditada

- **E-mail e senha:** `src/app/login/actions.ts` chama `createSupabaseAuthClient().auth.signInWithPassword`; o cliente SSR grava a sessão em cookies Supabase. A action consulta a administração ativa e resolve o destino com `resolvePostLoginPath`. Para quem cai em `/area`, consulta membership ativa e `my_member_churches` antes do redirecionamento de membro.
- **Google:** o caminho opcional já existente é Firebase Client SDK → `POST /api/auth/firebase/session` → Flask `/api/v1/identity/firebase/session` (e provisionamento controlado, se necessário) → `current_identity_id()` sob o token do usuário. O broker mapeia `(provider, issuer, subject)` a UUID canônico; e-mail não faz vínculo. A tela só expõe Google se as duas flags Firebase estiverem ligadas e Google estiver listado. A nova interface não faz fallback automático.
- **Identidade e autorização:** identidade canônica em `koinon_private.identities`; UUIDs existentes Supabase são preservados. Administração exige `platform_administrators.active`; gestor depende de membership válida; membro usa `my_member_churches`. A autorização real continua no servidor e em RLS. Seleção de organização/comunidade já existente permanece fora da tela de login.
- **Cookies e proxy:** Supabase usa `@supabase/ssr`; Firebase mantém ID token em cookie `HttpOnly`, `Secure` em produção, `SameSite=Lax` e vida limitada ao token. Proxy verifica sessão Supabase ou faz triagem de expiração Firebase; páginas e consultas fazem validação de identidade/membership. A troca para sessão Supabase limpa cookie Firebase residual.
- **Recuperação:** `/recuperar-senha` chama `resetPasswordForEmail` com resposta indistinguível para contas existentes e inexistentes; callback faz troca do código, e a rota de nova senha exige usuário autenticado.

## Problema e causa das tentativas anteriores

O JSX da página publicada renderizava o `FirebaseAuthPanel` completo quando ambas as flags estavam ligadas: login, cadastro, recuperação Firebase e botões sociais, além do formulário Supabase. Os dois fluxos exibiam erros em regiões separadas. A copy também chamava o destino de “ambiente piloto”. Isso comprova a causa dos formulários e da ambiguidade.

Os valores de produção e registros das tentativas não estão no repositório, então não há prova suficiente para atribuir as falhas anteriores a credenciais, indisponibilidade ou conflito de sessão. Os caminhos Firebase podem retornar erros próprios do provedor ou `dependency_unavailable` quando broker/Admin/configuração não estão prontos; isto é hipótese técnica verificável nos logs do operador, não uma causa confirmada. Os exemplos versionados mantêm flags Firebase desligadas.

## Vercel e deploy

Na `main` consolidada, `vercel.json` desabilitava auto-deploy apenas para `docs/rc2-go-live`; qualquer branch omitida continuava habilitada por padrão. A regra desta branch foi acrescentada como `"hotfix/unified-authentication": false`, para que pushes e PR desta correção não iniciem deploy/preview automático. O padrão de `main` não foi alterado; um futuro merge continua sujeito à configuração normal de deploy e exige autorização separada. Referência: [Git Configuration do Vercel](https://vercel.com/docs/project-configuration/git-configuration).

## Decisão

A entrada comercial oferece uma única credencial e um formulário Supabase, mais Google como ação explícita e opcional pelo fluxo Firebase já auditado. Não há tentativa sequencial entre provedores nem associação automática por e-mail. O Google não usa OAuth nativo do Supabase porque o Supabase documenta linking automático para identidades OAuth com o mesmo endereço; ver [Identity Linking](https://supabase.com/docs/guides/auth/auth-identity-linking). Facebook e login/cadastro por senha Firebase deixam de aparecer na página comercial.

Essa compatibilidade depende de o Firebase continuar desligado no host comercial, como nos exemplos versionados, ou de usuários Firebase ativos terem uma identidade Google utilizável/vínculo canônico aprovado. A configuração real de produção não foi lida; revisar este ponto antes de aprovar o PR. Nenhuma conta, senha ou vínculo foi alterado.

## Validação

`e2e-firebase/firebase-ui.spec.ts` agora verifica formulário único, Google condicionalmente configurado, toggle de senha, erro único e recuperação Supabase usando fixture local. Os fluxos Supabase de gestor, membro, administrador, sessão, logout, recuperação, redirecionamento e isolamento continuam cobertos pelas suítes existentes do CI (`tests/` e `auth-stack-smoke`). A presença do botão Google em fixture não prova autenticação real no Firebase/Google.

Validação local: typecheck; ESLint nos arquivos alterados; Vitest focado (7 arquivos, 43 testes após ajustes); Playwright isolado de autenticação (6/6 desktop e mobile, após alinhar assertions com o nome acessível histórico); revisão visual local a 1280 e 390 px, sem overflow e com um formulário. No CI, `quality` (incluindo build Next.js), `isolated-sql` e `infrastructure` passaram. `auth-stack-smoke` apontou dois contratos dos testes existentes: o toggle não pode incluir “senha” no nome acessível porque conflita com `getByLabel("Senha")`; e o submit deve ser localizável como “Entrar com segurança”. O botão agora apresenta “Entrar” visualmente e esse nome acessível histórico; o teste da nova interface valida ambos. CI será reexecutado para validar essa solução. O login Google foi verificado como opção visível em configuração simulada, não autenticado contra Google real. Flags/logs reais de produção continuam indisponíveis. Nenhum resultado de produção ou homologação real é presumido.
