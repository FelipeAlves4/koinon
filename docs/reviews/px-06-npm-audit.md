# PX 06 · npm audit: classificação das vulnerabilidades

Data da análise: 2026-12-10. Fonte: `npm audit` na branch `launch/px-06-stabilization`. Nenhum `npm audit fix --force` foi executado.

| Pacote | Gravidade | Tipo | Impacto em runtime | Decisão |
| --- | --- | --- | --- | --- |
| `cross-spawn` 7.0.0–7.1.0 | alta (injeção de comando no Windows) | transitiva, só dev (ESLint) | nenhum: não entra na imagem de produção nem roda no servidor | **Corrigido** (7.1.2) com `npm update cross-spawn minimatch`; o lockfile mudou 6 linhas |
| `minimatch` 11.0.6–11.0.9 | baixa | transitiva, só dev (typescript-eslint) | nenhum | **Corrigido** pelo mesmo comando |
| `@grpc/grpc-js` ≤1.13.5 | alta | transitiva de `firebase` → `@firebase/firestore` | o código só importa `firebase/app` e `firebase/auth` (login social, desativado por flag). Firestore e gRPC não são usados. | **Aceito e adiado**; ver abaixo |
| `@firebase/firestore`, `@firebase/firestore-compat`, `firebase` | alta (herdam a de grpc) | `firebase` é direta | idem | **Aceito e adiado** |

## Por que o Firebase não foi atualizado agora

A correção oferecida é `firebase@13.5.0`, uma atualização de versão maior. Ela mexe em todo o fluxo de login social (`src/lib/firebase/*`, `firebase-sign-in`, `firebase-session-sync`), que o produto mantém **desligado por feature flag**. Atualizar agora ampliaria o risco do ciclo de estabilização sem reduzir exposição real: o trecho vulnerável (servidor gRPC do Firestore) não é carregado.

**Critério para fechar:** atualizar `firebase` para a 13.x em uma etapa própria, antes de ligar qualquer provedor Firebase, rodando `npm test`, `tests/phase03b3-auth.spec.ts` e as telas de login. Registrar o resultado no HANDOFF.

Verificação feita: `git grep "firebase/firestore"` em `src/` não retorna nada.
