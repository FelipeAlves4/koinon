# LEGAL 01C · Contratos para a integração da branch de membros (Codex)

Valem para qualquer código novo que toque dados protegidos. O portão de aceite está no banco (`koinon_private.is_non_anonymous()` → `legal_gate_ok()`), então **seguir o contrato de autorização existente já é o que respeita o aceite**.

## 1. Autorização
1. Toda política RLS, RPC `security definer` ou rota nova deve autorizar por `has_active_membership`, `is_active_organization`, `is_platform_administrator` ou `assert_*` (e, no Flask, por `require_tenant`, que lê o vínculo com o token do usuário). Isso fecha o acesso sem aceite automaticamente, para gestor, colaborador, membro, administrador e identidade externa.
2. Uma função `security definer` exposta a `anon`/`authenticated` **sem** nenhum desses helpers (direto ou chamando função que os use) **falha** o teste `supabase/tests/legal_01c.sql` (inventário em tempo de execução). Só entra na lista `exempt_fns` do teste se for necessária ao aceite, à identidade ou aos direitos do titular, com justificativa na revisão.
3. Não conceder `EXECUTE` de `koinon_private.assert_*` ao papel `authenticated`: testes usam as operações públicas (ex.: `public.save_communication_template`).
4. Política que lê só pelo UUID da identidade (sem helper) precisa de política **restritiva** com `koinon_private.legal_gate_ok()`, como `connect_messages_legal_gate`.
5. Não redefinir `is_non_anonymous`, `has_active_membership`, `is_active_organization` ou `is_platform_administrator` sem manter a chamada a `legal_gate_ok()` (teste `legal-gate.test.ts` falha).

## 2. Acessível sem aceite (não pode ser bloqueado)
Páginas `/privacidade`, `/termos-de-uso`, `/cookies`, `/exclusao-de-dados`; `/aceite`; logout (`signOut*`); `/login` e recuperação de conta; vínculo de identidade; `/meus-dados` com `my_request_organizations`, `submit_data_subject_request`, `cancel_data_subject_request`; `current_identity_id`; `legal_pending_documents`; `accept_legal_document`. Qualquer tela nova de direito do titular deve usar RPC própria fora do portão, nunca `getPilotSession`/`getAreaContext`.

## 3. Front-end
- Páginas protegidas do Next chamam `requirePilotSession()` ou `requirePlatformAdministrator()` (ambos já chamam `requireLegalAcceptance()`); uma página nova que autentique de outra forma deve chamar `requireLegalAcceptance()`. Redireciona para `/aceite`, que o banco confirma.
- A Área do Membro deve ser tratada como qualquer outra área protegida; um membro **sem** vínculo ativo cai em "acesso pendente" por `own_membership`, e sem aceite o portão vem antes.
- Apresentação: reutilizar `AcceptanceCard`, `LegalLinks`, `CookiePreferencesButton`. Prévia: `/visual-test/aceite` (só `NODE_ENV=development`).
- Armazenamento local/cookies novos: usar `consentAllows("preferences")` (`src/lib/consent/client.ts`) e listar o item em `OPTIONAL_STORAGE_KEYS` e na Política de Cookies; nada opcional antes da autorização. Análise e marketing só existem se forem criados de verdade (categoria, política e teste).
- Conflito de arquivos: `area-shell-client.tsx` ganhou 3 pequenos trechos (leitura/escrita da preferência de menu com consentimento, link "Meus dados e privacidade" e "Preferências de cookies"); preservar ao integrar.

## 4. Banco
- Migration `20261220120000_legal_01_acceptance_and_requests.sql` (não aplicada) depende de `koinon_private.identities`; as FKs são canônicas (33 no total em `auth_01b1_identity.sql`). Uma branch que acrescente FKs canônicas deve somar à contagem desse teste.
- Sem linha em `legal_document_versions`, nada é exigido. Publicar = migration própria depois da aprovação jurídica.
- Ordem: aplicar a migration antes do código novo; falha na consulta do portão leva a `/aceite` (falha fechada).

## 5. Cobertura efetiva (o que prova e o que não prova)
Prova: matriz sem aceite/desatualizado/válido para gestor, colaborador, identidade externa (Firebase sintético) e administrador; tentativa de escrita direta; isolamento entre usuários; inventário em tempo de execução. Não prova: comportamento de **todas** as RPCs (o inventário é estrutural, por texto da função e chamadas diretas/indiretas por nome), nem login real com Google, nem rotas Flask ponta a ponta com token real.
