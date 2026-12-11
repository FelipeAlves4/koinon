# PX 06 · Estabilização do produto e prontidão comercial

Branch: `launch/px-06-stabilization` (a partir de `homologation/aud-02-integration-ci`, versão instalada na homologação). Nada foi aplicado em produção, na homologação instalada, no Supabase/Firebase/Vercel remotos nem em provedor real de WhatsApp. A Área do Membro (Codex) não foi tocada.

## 1. Problemas da validação humana e o que mudou

| # | Problema relatado | Correção | Onde |
| --- | --- | --- | --- |
| 1 | Login sempre caía em `/area` | Administrador global vai para `/platform`; gestor e colaborador, para `/area`; `next` só aceita caminhos internos conhecidos; não-administrador nunca chega a `/platform` | `src/lib/post-login.ts`, `src/app/login/actions.ts` |
| 2 | `/platform/acessos` exigia UUID digitado | Vínculo por e-mail da conta + igreja + função; validação e mensagens no servidor (`assign_organization_membership_by_email`) | migration `20261217120000`, `src/app/platform/*` |
| 3 | Vínculo inválido mostrava erro do Next.js | Todas as ações de `/platform` devolvem `{ok, message}`; o formulário mostra a mensagem, sem tela de erro | `src/app/platform/actions.ts` |
| 4 | Colaborador via módulos sem acesso | Menu lateral e barra móvel só mostram o que o papel abre; páginas e RLS continuam sendo a proteção real | `src/lib/area-navigation.ts` |
| 5 | Auditoria em inglês | Rótulos e detalhes em português | `src/lib/platform/audit-labels.ts` |
| 6 | Caso "Gabriel Silva" (sem destinatário na Central) | Era o comportamento correto: o Connect criava pessoa sem telefone. Agora o Connect pergunta o telefone (opcional), avisa quando falta, a ficha mostra por que a pessoa não está apta, e a Central explica o vazio | migration `20261217130000`, `connect-panel`, ficha da pessoa, Central |

## 2. Telefone único e Connect conversacional

- Uma regra de telefone para Pessoas, Connect e formulários públicos: `src/lib/phone.ts` (TypeScript) e `koinon_private.is_valid_contact_phone` / `connect_normalize_phone` (SQL). O telefone continua opcional. A regra de **elegibilidade** (`koinon_whatsapp.ineligibility`) não foi alterada nem flexibilizada.
- Connect aceita variações (`cadastre`, `registre`, `adicione`, `inclua`, `crie`), entende nome, situação, congregação e telefone na mesma frase, pergunta o que falta, oferece congregações como opções clicáveis, permite seguir "sem telefone" com aviso e mostra nomes, nunca identificadores. Interpretação determinística; nenhum provedor pago. Toda escrita continua exigindo confirmação do gestor.
- Conversas podem ser arquivadas (somem da lista; mensagens e auditoria permanecem).
- A ficha da pessoa mostra "apta / não apta para WhatsApp" por finalidade, com o motivo (sem telefone, telefone fora do padrão, sem consentimento, descadastro, arquivada). O número nunca é devolvido pelo diagnóstico.

## 3. Automações e cuidado

- Remover automação: sem histórico de envio é **excluída**; com histórico é **arquivada**. Em ambos os casos a linha e a auditoria ficam, mensagens pendentes são **canceladas** (nunca despachadas) e uma automação removida não pode ser editada nem ativada (gatilho no banco). Confirmação na tela.
- Cuidado: rótulos de prioridade em português e "Concluir acompanhamento" (confirma e move para "Integrado"; histórico e tarefas permanecem). Nenhuma pessoa é apagada.

## 4. Infraestrutura

- Gunicorn: `--no-control-socket` no `CMD` (`backend/Dockerfile`) elimina `Control server error: [Errno 30]` com sistema de arquivos somente leitura. O teste de permissões da imagem agora sobe o backend com `--read-only` e falha se o aviso voltar. As provas de cold start, Docker direto, Docker via sudo e umask restritivo não foram alteradas.
- npm audit: ver `docs/reviews/px-06-npm-audit.md`. Dois itens só de desenvolvimento corrigidos no lockfile; a cadeia `firebase` (4 altas) fica documentada e adiada com critério de fechamento. Nenhum `--force`.

## 5. Evidências

CI verde nos 4 jobs (quality, isolated-sql, auth-stack-smoke, infrastructure) no commit `828646d`: https://github.com/FelipeAlves4/koinon/actions/runs/48703974470. Cobertura nova:
- Vitest: `post-login`, `phone`, `contact-readiness`, `area-navigation`, `audit-labels`, `membership-messages`, `area-shell`.
- SQL (pilha descartável do CI): `px06_platform_membership.sql`, `px06_phone_connect.sql`, `px06_automation_remove.sql`.
- Playwright: `px06-access.spec.ts` (redirecionamento por papel, administrador sem vínculo, formulários sem tela de erro, navegação do colaborador, auditoria em português) e `px06-people-connect.spec.ts` (Connect sem telefone, arquivar conversa, ficha explica a inaptidão, edição posterior do telefone persiste e remove o bloqueio de telefone).
- Limitação local: o PC de desenvolvimento não tem Docker; SQL e Playwright autenticado só rodam no CI.

## 6. Não coberto nesta etapa (honestidade sobre o escopo)

- Painel dedicado do colaborador (hoje ele vê a visão geral e o cuidado das próprias tarefas).
- Estados de carregamento/erro revisados em todas as telas, e o conjunto completo de capturas em 320/390/768/desktop (as capturas do CI cobrem Connect, ficha e navegação).
- Convites seguros (apenas a estrutura de vínculo por e-mail foi preparada; não há envio).
- Atualização do `firebase` para a 13.x.
- Excluir tarefas/Kanban além de "Concluir acompanhamento".

## 7. Atualização incremental da homologação (preserva dados sintéticos)

Procedimento completo, com comandos exatos (SCP/SSH, backup, reversão e validação humana): `docs/operations/homologation-incremental-update.md`. A prova automatizada roda no job `update` do workflow de homologação. O resumo abaixo é apenas orientativo.

Só com autorização explícita do responsável e fora desta branch de trabalho.
1. Confirmar CI verde no commit alvo da branch.
2. Backup lógico do banco `koinon-hml` e do volume de estado antes de qualquer mudança.
3. Trazer o commit alvo para o clone usado pela homologação (cópia sanitizada, sem histórico privado).
4. Reconstruir as imagens `api` e `web` (o `CMD` do Gunicorn mudou).
5. Executar `deploy/homologation/up.sh`: ele aplica **somente** as migrations ainda não registradas (`20261217120000`, `20261217130000`, `20261217140000`, todas aditivas) e **não repete** o seed (estado `seed:base`/`seed:church` já marcado), preservando usuários e dados sintéticos.
6. Rodar `status.sh` e a verificação de saúde; repetir a validação humana dos 4 perfis.
7. Reversão: as migrations são aditivas e não têm script de volta; reverter = restaurar o backup do passo 2 e as imagens anteriores.

## 8. Critérios GO / NO-GO para a próxima etapa

**GO para atualizar a homologação** se: CI verde (4 jobs); `px06-*` verdes; `git diff --check` limpo; relatório de npm audit sem alta de runtime nova; nenhuma regra de elegibilidade ou RLS enfraquecida.
**GO para considerar piloto comercial** somente depois de: nova validação humana dos 4 perfis na homologação atualizada; itens da seção 6 priorizados (no mínimo painel do colaborador e estados de erro); atualização do `firebase` antes de ligar login social.
**NO-GO** se qualquer verificação de isolamento entre organizações, consentimento ou descadastro regredir, ou se for necessário flexibilizar a elegibilidade para um fluxo funcionar.
