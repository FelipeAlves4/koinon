# Importação de pessoas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O gestor importa uma planilha `.xlsx`/`.csv` de pessoas com prévia, autorização de WhatsApp marcada e sem disparar boas-vindas.

**Architecture:** O navegador lê e valida o arquivo com funções puras. Uma server action confere repetidos e chama a RPC `import_people`, que grava o lote, a autorização e a auditoria no PostgreSQL.

**Tech Stack:** Next.js 16 (ler `node_modules/next/dist/docs/` antes), React 19, Supabase/PostgreSQL, Zod 4, Vitest, `read-excel-file` 9.x.

**Spec:** `docs/superpowers/specs/2026-12-23-people-import-design.md`

## Global Constraints

- Máximo de 2.000 linhas; acima disso o arquivo é recusado inteiro.
- Só gestor ativo (`koinon_private.assert_people_manager`).
- Situação aceita: `membro`, `visitante`. Finalidades: `acolhimento`, `eventos`, `comunicados`.
- Autorização vem marcada. Texto exato: "Estas pessoas autorizam receber mensagens da igreja pelo WhatsApp".
- Telefone pela regra de `src/lib/phone.ts` (`optionalPhone`).
- Migration aditiva; nunca aplicar em ambiente hospedado. Não editar migrations existentes.
- Sem dados reais em teste, fixture ou log. Nenhum envio.
- Cada commit atualiza `docs/ai/HANDOFF.md`. Skills: `koinon-database`, `koinon-security`, `koinon-design-system`.
- Branch a partir de `origin/main` atualizada.

## Review Focus

- CSV do Excel brasileiro (`;`, Windows-1252): "João Conceição" chega com acentos (Tarefa 2).
- Telefone que o Excel guardou como número (`11999998888`, `5511999998888`): vira `+5511999998888` (Tarefa 2).
- Clique duplo ou reenvio após queda de rede: mesmo `import_id` não duplica (Tarefa 1).
- Família com o mesmo telefone na planilha: a segunda linha aparece como possível repetida, não some (Tarefa 2).
- Célula começando com `=` devolvida no CSV de recusadas: não executa fórmula (Tarefa 4).

---

### Task 1: Banco

**Files:**
- Create: `supabase/migrations/20261231120000_people_import.sql`
- Create: `supabase/tests/people_import.sql`
- Modify: `.github/workflows/ci.yml` (job `auth-stack-smoke`, depois de `manager_congregations.sql`)

**Interfaces — Produces:**
- `people.imported_at timestamptz`, `people.birth_date date` (check `>= '1900-01-01'`).
- `public.people_imports(id uuid primary key, organization_id uuid, actor_user_id uuid, file_name text, total integer, imported integer, consent_declared boolean, skipped jsonb, created_at timestamptz)`; RLS de leitura só gestor.
- `public.import_people(p_import_id uuid, p_organization_id uuid, p_file_name text, p_consent_declared boolean, p_rows jsonb) returns jsonb` → `{"imported": n, "skipped": [{"line": n, "reason": "duplicate"|"invalid"}]}`.
  Linha: `{"line","name","status","congregation_id","phone","email","birth_date","allow_whatsapp","confirm_duplicate"}`.
- `public.set_person_birth_date(p_person_id uuid, p_organization_id uuid, p_birth_date date) returns void`.

- [ ] **Step 1:** Escrever `supabase/tests/people_import.sql` no formato de `manager_congregations.sql` (transação com `rollback`, `pg_temp.ensure`/`denied`, última linha `people_import: all checks passed`). Casos:
  - automação ativa `novo_membro` e `novo_visitante`: após importar, `communication_outbox` não ganha linha; após `set_communication_consent(..., false)` e `true` numa importada, também não;
  - controle: `save_person` de pessoa nova continua gerando linha;
  - `allow_whatsapp=true` com telefone → 3 linhas `allowed` em `communication_preferences`; `false` ou sem telefone → 0;
  - mesmo `p_import_id` duas vezes → mesma resposta, contagem de `people` inalterada;
  - telefone repetido sem `confirm_duplicate` → `skipped` `duplicate`; com → importa;
  - linha com nome vazio → `skipped` `invalid`, as demais entram;
  - negados: colaborador, gestor de outra organização, congregação de outra organização, 2.001 linhas, anônimo;
  - auditoria: `people_audit_log` com `action='person_imported'` e `details->>'import_id'`; consentimento com `details->>'source'='import'`.
- [ ] **Step 2:** Rodar em stack descartável: `psql -v ON_ERROR_STOP=1 "$DB_URL" -v manager_a=… -f supabase/tests/people_import.sql`. Esperado: falha `function public.import_people does not exist`. Sem Docker local, a prova é o CI.
- [ ] **Step 3:** Escrever a migration. Pontos que o teste não determina:
  - `security definer set search_path=''` em `koinon_private`, wrapper `security invoker` em `public`, `revoke` de `public, anon`, como em `save_person_checked`;
  - trava `pg_advisory_xact_lock(hashtextextended('signup:'||org, 0))`, a mesma do cadastro manual;
  - bloco `begin … exception` por linha, para uma linha ruim não derrubar o lote;
  - repetido: mesma regra de `save_person_checked` (telefone ou e-mail);
  - recriar `people_audit_log_action_check` incluindo `person_imported`;
  - `create or replace` de `flow_people_trigger` e `flow_consent_trigger`, copiando o corpo de `20261204184811` e acrescentando: não chamar `flow_dispatch_person` se `imported_at is not null`. O bloqueio por consentimento revogado continua igual.
- [ ] **Step 4:** Adicionar o teste ao CI com `grep -qx "people_import: all checks passed"`. Rodar e ver passar.
- [ ] **Step 5:** Commit `feat(people): add bulk import RPC that skips welcome automations`.

### Task 2: Leitura e validação do arquivo

**Files:**
- Create: `src/lib/people-import.ts`, `src/lib/people-import.test.ts`

**Interfaces — Produces:**
```ts
export const MAX_IMPORT_ROWS = 2000;
export type Field = "name" | "phone" | "email" | "status" | "congregation" | "birthDate" | "optOut";
export type Mapping = Partial<Record<Field, number>>;
export type ImportRow = { line: number; name: string; status: "membro" | "visitante"; congregationId: string;
  phone: string | null; email: string | null; birthDate: string | null; allowWhatsapp: boolean };
export type RowResult = { line: number; row?: ImportRow; error?: string; duplicate?: "file" | "existing" };
export function decodeCsv(bytes: Uint8Array): string;
export function parseCsv(text: string): string[][];
export function suggestMapping(header: string[]): Mapping;
export function buildRows(cells: unknown[][], mapping: Mapping, defaults: { status: "membro" | "visitante"; congregationId: string; allowWhatsapp: boolean },
  congregations: { id: string; name: string }[], today: string): RowResult[];
export function markDuplicates(rows: RowResult[], existing: { phones: Set<string>; emails: Set<string> }): RowResult[];
```

- [ ] **Step 1:** Testes:
```ts
it("reads Brazilian Excel CSV", () => {
  const bytes = Uint8Array.from(Buffer.from("Nome;Telefone\r\nJoão Conceição;(11) 99999-8888\r\n", "latin1"));
  expect(parseCsv(decodeCsv(bytes))).toEqual([["Nome", "Telefone"], ["João Conceição", "(11) 99999-8888"]]);
});
it("suggests columns", () => expect(suggestMapping(["Nome completo", "Celular", "E-mail", "Situação", "Congregação", "Data de nascimento", "Não enviar WhatsApp"]))
  .toEqual({ name: 0, phone: 1, email: 2, status: 3, congregation: 4, birthDate: 5, optOut: 6 }));
```
  E, para `buildRows`/`markDuplicates`: telefone numérico `11999998888` e `5511999998888` → `"+5511999998888"`; aspas com `;` e quebra de linha dentro do campo; `"05/03/1990"`, `"1990-03-05"` e `Date` → `"1990-03-05"`; `"31/02/1990"` e data futura → erro; nome vazio → `error: "Informe o nome"`; congregação desconhecida → erro; situação "Membro"/"VISITANTE" aceitas, "líder" → erro; `optOut` "sim" → `allowWhatsapp: false`; sem telefone → `allowWhatsapp: false`; linhas vazias ignoradas; `line` é a linha da planilha (cabeçalho = 1); 2.001 linhas → `buildRows` lança `"A planilha passa de 2000 linhas"`; segundo telefone igual na planilha → `duplicate: "file"`, existente → `"existing"`.
- [ ] **Step 2:** `npm test -- src/lib/people-import.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar. Em `optOut`, a coluna significa "não receber": `sim`, `s`, `x`, `true`, `1` desmarcam. Se o cabeçalho for afirmativo (contém "autoriza" ou "receber" sem "não"), `não`, `nao`, `n`, `false`, `0` desmarcam. `decodeCsv`: `TextDecoder("utf-8", { fatal: true })`, depois `windows-1252`.
- [ ] **Step 4:** Mesmo comando → PASS; `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(people): parse and validate people spreadsheets`.

### Task 3: Server actions

**Files:**
- Create: `src/app/area/pessoas/import-actions.ts`, `src/app/area/pessoas/import-actions.test.ts`

**Interfaces — Consumes:** `ImportRow`, `MAX_IMPORT_ROWS`, RPC `import_people`.
**Produces:**
```ts
export async function findExistingContacts(organizationId: string, phones: string[], emails: string[]): Promise<{ phones: string[]; emails: string[] }>;
export async function importPeople(input: { importId: string; organizationId: string; fileName: string; consentDeclared: boolean;
  rows: (ImportRow & { confirmDuplicate: boolean })[] }): Promise<{ ok: true; imported: number; skipped: { line: number; reason: "duplicate" | "invalid" }[] } | { ok: false; message: string }>;
```

- [ ] **Step 1:** Testes com Supabase simulado: não gestor é recusado antes de qualquer consulta; 2.001 linhas → `ok:false` sem RPC; linha com `congregationId` não-UUID → `ok:false`; `findExistingContacts` consulta em blocos de 200 e sempre filtra `organization_id`; `consentDeclared:false` envia `allow_whatsapp:false` em todas as linhas; erro da RPC vira mensagem genérica, sem o texto do banco.
- [ ] **Step 2:** `npm test -- src/app/area/pessoas/import-actions.test.ts` → FAIL.
- [ ] **Step 3:** Implementar, revalidando tudo com Zod (o navegador não é confiável) e repetindo `assertManager` de `actions.ts` (mover para `src/app/area/pessoas/assert-manager.ts`, usado pelos dois). `revalidatePath("/area/pessoas")` no sucesso.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(people): add import server actions`.

### Task 4: Janela de importação

**Files:**
- Create: `src/components/people-import.tsx`, `src/components/people-import.test.tsx`
- Modify: `src/components/people-panel.tsx` (botão "Importar planilha" ao lado de "Nova pessoa"), `src/app/area/pessoas/people.css`, `src/lib/finance.ts` (exportar `csvCell`), `package.json`

**Interfaces — Consumes:** Tarefas 2 e 3; `Dialog`/`DialogContent` de `@/components/ui/dialog`; `Congregation` de `people-panel`.
**Produces:** `export function PeopleImport({ organizationId, congregations }: { organizationId: string; congregations: Congregation[] })`.

- [ ] **Step 1:** `npm install read-excel-file@^9`. Ler o README instalado e confirmar a forma do retorno de `read-excel-file/browser` antes de usar. Carregar com `import()` só ao escolher um `.xlsx`.
- [ ] **Step 2:** Testes (CSV sintético, actions simuladas): após escolher o arquivo aparecem as colunas sugeridas; a opção de autorização vem marcada; a prévia mostra contagens de prontas, com erro e possíveis repetidas; repetida só é enviada se marcada; botão desabilitado durante o envio; dois cliques geram uma chamada; reenvio após falha usa o mesmo `importId`; o CSV de recusadas tem célula `'=SOMA(A1)` para entrada `=SOMA(A1)`; a tela final diz "Mensagens programadas que ainda não foram enviadas podem incluir as pessoas importadas".
- [ ] **Step 3:** Rodar → FAIL. Implementar em três passos na mesma janela (arquivo, colunas, prévia) mais o resumo. `importId` = `crypto.randomUUID()` criado ao abrir a prévia. Prévia mostra no máximo 50 linhas por grupo, com o total. Modelo CSV com BOM e `;`. Arquivo acima de 5 MB é recusado antes da leitura.
- [ ] **Step 4:** Rodar → PASS; `npm run typecheck`, `npm run lint`, `npm run build`.
- [ ] **Step 5:** Conferir no navegador (desktop e 375 px) em `/visual-test/vazios?tela=pessoas`.
- [ ] **Step 6:** Commit `feat(people): import spreadsheet dialog`.

### Task 5: Data de nascimento na ficha

**Files:**
- Modify: `src/app/area/pessoas/[id]/page.tsx`, `src/app/area/pessoas/actions.ts`, `src/components/people-panel.tsx` (`PersonEdit.birth_date`, campo no formulário), `actionLabel` (`person_imported: "Cadastro importado"`)
- Test: `src/app/area/pessoas/actions.test.ts`

**Interfaces — Consumes:** RPC `set_person_birth_date`.
**Produces:** `savePerson` aceita o campo `birthDate` (`""` ou ISO) e grava depois de `kind: "saved"`.

- [ ] **Step 1:** Testes: `birthDate` futura → `kind:"invalid"` com "Data de nascimento inválida"; vazia limpa o campo; falha da segunda RPC devolve "Cadastro salvo, mas a data de nascimento não foi gravada".
- [ ] **Step 2:** Rodar → FAIL; implementar; rodar → PASS. A ficha mostra "Nascimento" em `dd/mm/aaaa` sem deslocar o dia por fuso.
- [ ] **Step 3:** `npm test`, `npm run typecheck`, `npm run lint`, `git diff --check`.
- [ ] **Step 4:** Commit `feat(people): birth date on the profile`.

## Antes de produção

A migration só é aplicada com pedido explícito do operador. O texto legal de privacidade deve mencionar a importação e a origem da autorização (pendência em `docs/legal/`).
