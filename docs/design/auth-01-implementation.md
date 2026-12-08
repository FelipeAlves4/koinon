# AUTH-01 · Experiência de autenticação

Estado em 2026-12-08: **01A sem alteração visual**. O login Supabase segue funcional; o painel Firebase existente continua experimental, atrás de `FIREBASE_AUTH_ENABLED` e `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED`. Seus botões Google, Facebook e e-mail só devem aparecer em ambiente no qual o provedor correspondente esteja configurado. Nesta etapa as flags ficam falsas, então nenhuma ação inoperante é exposta no fluxo ativo. Apple continua ausente.

Na 01B, a tela deve usar os componentes/tokens aprovados em `DESIGN.md`, `UX-CONTRACT.md` e `docs/design/components.md`. Estados necessários: carregando, erro específico, e-mail não verificado, recuperação, acesso pendente sem membership, sessão expirada, logout e sessão ativa. O novo provedor só pode encaminhar ao workspace depois de sessão server-side e autorização multi-tenant demonstradas. Cadastro não cria acesso a igreja. O login Supabase será preservado durante a transição.

Evidência visual solicitada em `docs/evidence/auth-01/` está pendente da implementação 01B e de Playwright autenticado. Não são criadas capturas fictícias nem são substituídas as imagens já modificadas em `docs/screenshots/`.

Care 2.0: a migration `20261203180713_koinon_care.sql`, as ações e telas Care existem. O documento `product-evolution-06-implementation.md` registra Care 2.0 implementado, mas a evidência SQL de aceite Care não estava no CI; o Journey Builder 06B e versões configuráveis seguem pendentes e estão fora de AUTH-01.
