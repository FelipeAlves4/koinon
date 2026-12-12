# LAUNCH INTEGRATION 01 · integração local

## Bases e estado

- Branch isolada: `launch/commercial-release-01`, a partir de `f65e0e85f435aa64c376850bfb1b5526f70f45f9` (`launch/px-06-stabilization`) e `35e9ce4` (`feature/member-experience-01`). As branches originais não foram alteradas.
- CI da Área do Membro `48857475356`: quatro jobs aprovados, conforme confirmação externa do responsável.
- CI comercial `48864315071`: `auth-stack-smoke` vermelho por timeout no teste mobile de sessão Firebase; os demais jobs passaram. Esta integração não é uma release definitiva.
- Capturas feitas antes das alterações de interface: `docs/evidence/commercial-release-01`. Desktop autenticado veio do artefato desse CI comercial, e mobile da rota de prévia dos mesmos componentes de apresentação da Área do Membro. `08-configuracoes-demo.png` é demonstração local, pois não houve backend autenticado disponível para Configurações.

## Decisões de integração

- Histórico remoto lido em 11/12/2026 no projeto Supabase Koinon `hnqxjoqqvngfsacebvgp`: a última migration aplicada era `20261213120000_care_journey_step_options`. Os prefixos concorrentes `20261217120000` e `20261219120000` não constavam. Somente nesta branch, ME 01 passou a `20261217150000_member_experience_01.sql` e ME 03 a `20261219130000_member_experience_03.sql`; conteúdo SQL preservado. Nenhuma migration remota foi renumerada ou aplicada.
- O login conserva o encaminhamento da administração comercial e resolve conta pastoral ou de membro após autenticação. Após o aceite legal, o acesso inicial a `/area` encaminha quem tem apenas vínculo de membro para `/comunidade`. Uma única rota `/convite/[token]` distingue o token comercial de 43 caracteres do slug de membro de 22 caracteres e reutiliza as respectivas ações.
- `/comunidade` exige `requireLegalAcceptance()` antes de consultar dados. O shell preserva links de privacidade e preferências de cookies junto com a navegação e o reinício do tour para gestores autorizados.
- A animação de splash só grava a preferência na sessão com consentimento; a revogação limpa a chave. Nenhum sistema paralelo de identidade ou tutorial foi criado.
- Os testes SQL de identidade contam separadamente as FKs de ME 01/02/03 e incluem LEGAL 01C na base canônica. O workflow contém os testes de ME e LEGAL 01C, com indentação corrigida.
- O primeiro CI integrado apontou a prévia anônima de convite de membro no inventário LEGAL 01C. A função retorna só nome da igreja e validade para slug ativo de 22 caracteres; ela foi classificada explicitamente como exceção de pré-aceite, sem mudar suas permissões.

## Validação e bloqueadores

- `npm run typecheck`, `npm run lint`, `npm run build`: aprovados.
- Vitest direcionado de login, Firebase, shell e barreira legal: 45 testes aprovados. Execução local completa: 269 passaram, 2 pularam, 1 suite de integração Flask não iniciou porque o servidor sintético saiu no host Windows.
- Testes SQL com Supabase e Playwright autenticado devem rodar no CI da branch de integração. O CI comercial vermelho e a ausência de validação do banco integrado impedem merge de release ou deploy.
- Confirmar a história de migrations do ambiente de destino novamente imediatamente antes de aplicar qualquer migration. Não usar `db push` nesta etapa.
