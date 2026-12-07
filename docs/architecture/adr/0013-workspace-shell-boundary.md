# ADR 0013 — Shell operacional com apresentação interativa isolada

Status: **aceito** · 2026-12-07

## Contexto

O shell operacional era renderizado no servidor, mas precisava de preferência local de sidebar e drawer mobile. A área continua recebendo dados de `getAreaContext`, que verifica sessão, membership e escopo da organização no servidor.

## Decisão

`AreaShell` continua no servidor e consulta, sob a sessão Supabase/RLS existente, se o usuário pode ver o acesso à administração. Envia ao `AreaShellClient` apenas nome e ID das organizações já autorizadas, e-mail da conta e um booleano de acesso administrativo. O cliente controla somente apresentação: sidebar, drawer e preferência `koinon:workspace:sidebar-collapsed:v1`. Nenhum dado de pessoa, cuidado ou credencial é persistido nesse armazenamento.

O drawer usa o Radix Dialog já instalado. O seletor de organização navega para a rota existente com o ID; o servidor revalida a membership e resolve a organização autorizada. A visibilidade do link de administração não substitui a autorização da rota `/platform`.

```mermaid
flowchart LR
  Browser[Browser: estado visual] --> Shell[Next.js: shell e rotas]
  Shell --> Auth[Supabase Auth SSR]
  Shell --> RLS[Supabase RLS e memberships]
  Shell --> UI[AreaShellClient: navegação e drawer]
```

## Alternativas e consequências

Um shell integralmente client exigiria transferir o contexto operacional ao navegador. Uma preferência em cookie adicionaria escrita de sessão para um estado apenas visual. A decisão mantém a fronteira atual; adiciona uma leitura RLS de administrador por renderização do shell. O resultado `false` oculta o link, e a rota protegida continua a autoridade final.
