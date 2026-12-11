# Handoff entre agentes

## 2026-12-11 · COMMERCIAL LAUNCH 03 · CI Firebase, recuperação de senha, prontidão operacional

- **CI 48864315071, `firebase-ui.spec.ts:116` [mobile]:** `playwright.firebase.config.ts` não entregava o cookie `s23_consent` (a config principal e `support-consent.ts` já o fazem desde `4f1e141`), então o banner fixo cobria o botão "Mais" da navegação mobile e `openAccountMenu` esperava até o timeout. Correção: o mesmo `storageState` de consentimento decidido na config Firebase (logout só apaga `koinon-fb`; o banner segue testado em `legal-01.spec.ts`). Nenhum teste desabilitado, nenhum timeout alterado. **Não reproduzido localmente** (outro `next dev` do projeto ocupa o lock da pasta; não foi encerrado): confirmar no CI.
- **Recuperação de senha (Supabase Auth):** `/login` ganhou "Esqueci minha senha" → `/recuperar-senha` (resposta idêntica para e-mail existente, inexistente ou erro do provedor; só e-mail malformado é recusado) → e-mail com `{{ .SiteURL }}/redefinir-senha?token_hash=…` → `/redefinir-senha` (o token só é consumido ao **enviar** o formulário, via `verifyOtp(type:'recovery')`; também aceita `?code=` do link padrão; sessão comum sem token não troca senha; depois `signOut(global)` e `/login?reset=1`). Redirecionamento vem só de `KOINON_APP_ORIGIN` + caminho fixo (sem `next`); página com `referrer: no-referrer` e `noindex`. Código: `src/lib/auth/password-recovery.ts`, `src/app/recuperar-senha`, `src/app/redefinir-senha`; template local `supabase/templates/recovery.html` + `config.toml`. Testes: vitest (14, positivos e negativos, ações com Supabase simulado) e `tests/password-recovery.spec.ts` (3, passaram contra o dev server atual). **Não coberto:** envio real do e-mail (exige SMTP) e troca real de senha (exige Supabase com Auth); validar na homologação/produção com a checklist do runbook §3. Sem migration; Firebase/Google/Evolution continuam desligados.
- **Operação (nada executado):** `docs/operations/commercial-launch-03-runbook.md` (isolamento prod × hml, Site URL/Redirects/SMTP/confirmação, rota Caddy do webhook, canal por igreja, backup/rollback, lista de autorizações). Novos, opt-in: `deploy/conf.d/whatsapp-webhook.caddy.example` (só GET/POST no caminho exato da Meta, ≤ 1 MB, resto → 405/frontend), `deploy/compose.whatsapp-webhook.yml` (Caddy na rede interna `frontend_api`; exigiria atualizar `check-network-isolation.sh`), `deploy/production/backup-db.sh`, `deploy/production/wa-operator.sh` (adaptação do `wa-meta.sh operator`). `deploy/Caddyfile` ganhou `import /etc/caddy/conf.d/*.caddy` (sem arquivos = sem efeito). **Scripts só com `bash -n`; Caddyfile sem `caddy validate`** (sem Docker/Caddy aqui).
- A atualização de `launch/commercial-release-01` foi preparada por cherry-pick deste commit; as migrations conciliadas do destino permanecem intactas. Nenhuma configuração SMTP/Resend foi alterada. Os resultados de testes anotados acima pertencem ao checkout de origem; a validação integrada desta branch fica pendente do CI.

## 2026-12-11 · LAUNCH INTEGRATION 01 · preparação local

- Branch isolada `launch/commercial-release-01` integra a frente comercial em `f65e0e8` com a Área do Membro em `35e9ce4`; migrations concorrentes receberam versões únicas somente aqui após consulta ao histórico remoto, sem aplicação no banco.
- Capturas e limitações em `docs/evidence/commercial-release-01/README.md`; decisões, validação e bloqueadores em `docs/design/launch-integration-01.md`.
- Não executar merge nas branches originais nem deploy. O CI comercial `48864315071` ainda tem `auth-stack-smoke` vermelho e a validação integrada do banco está pendente.

## 2026-12-11 · COMMERCIAL LAUNCH 01 · estabilização (CI 48857384648 → nova execução aguarda)

- **Falha `commercial_launch_01.sql:105` ("linked as manager") era do teste, não da implementação.** `accept_organization_invite` retornou `ok` (asserção anterior passou); a leitura seguinte era feita como o colaborador, e a política `own_membership` só mostra vínculo de igreja com `status='active'` — a igreja do teste estava suspensa. RLS inalterada; a prova do vínculo agora é feita como dono da tabela (`reset role`). Teste novo: e-mail **não confirmado** nunca vincula (a confirmação segue obrigatória no aceite: `email_confirmed_at is not null`; o `enable_confirmations=false` do `config.toml` é só local).
- WhatsApp: o código interno `connected` do roteiro agora aparece como **"Roteiro concluído"** (controle manual; não prova conexão). A página da igreja mostra o **estado real do canal** vindo de `public.whatsapp_channels` (fonte do backend) pela nova função `organization_whatsapp_channel_status` (só administração global; só provedor/estado/simulado/data; a RLS da tabela segue restrita ao gestor). Conexão só vale com estado "Conectado" em canal não simulado.
- **Configurações externas pendentes para o lançamento (nada feito aqui):** aplicar migrations `20261220120000` e `20261221120000` (após backup); domínio definitivo com HTTPS e Site/Redirect URLs do Supabase Auth e CORS; SMTP próprio com SPF/DKIM/DMARC e textos em português, **confirmação de e-mail ligada no Supabase remoto**; limites contra abuso no cadastro; administrador global criado; Google desligado (exige AUTH-01C.2); versões legais aprovadas e publicadas + pendências de `docs/legal/02-…`; WhatsApp Meta: webhook permanente em HTTPS, verify token e app secret, empresa verificada, número e modelos aprovados, token permanente, flags `cloud` só pelo operador; Evolution indisponível; backup/restore testado e contato de suporte.
- Não executado localmente: SQL (sem Docker). Vitest da pasta `platform`, `tsc` e `eslint` limpos.

## 2026-12-11 · COMMERCIAL LAUNCH 01 · fluxo comercial mínimo para a igreja piloto (aguarda CI)

- **CI 48849557291 (`phase03b3-auth.spec.ts:337`) — hipótese confirmada por leitura**: `playwright.config.ts` entrega o cookie `s23_consent` via `storageState`; o teste "Links de cadastro" chama `clearCookies()` duas vezes (antes de abrir o link público e antes de conferir o link desativado), apagava a escolha e o banner fixo voltava a cobrir o "Enviar". Correção (`4f1e141`): `tests/support-consent.ts#clearSession` limpa os cookies de login e devolve a escolha (usado em todos os `clearCookies` de `phase03b3-auth.spec.ts`); `legal-01.spec.ts` segue sem cookie e testa o banner de verdade. Produto: enquanto o banner está visível, `CookieConsent` reserva o espaço dele no fim da página (`--cookie-banner-space`), então visitantes rolam o formulário acima do banner. Nenhuma asserção, timeout ou segurança mudou.
- **Já existia** (reaproveitado): cadastro da igreja, plano (`plan_code`), situação, vínculo por e-mail (`/platform/*`). **Novo** (migration aditiva `20261221120000_commercial_launch_01.sql`, **não aplicada**; teste `supabase/tests/commercial_launch_01.sql` ligado ao CI, **não executado localmente**, sem Docker):
  - Contrato + Pix manual: `record_organization_contract`, `confirm_organization_payment`; `change_organization_status('active')` agora exige contrato confirmado do plano atual (trocar o plano invalida a confirmação). Suspender/pendente seguem livres.
  - Convite do gestor: `create/revoke/accept_organization_invite`. Token 256 bits gerado no Next, só o SHA-256 vai ao banco (coluna sem SELECT), 72 h, uso único, um pendente por igreja+e-mail, aceite exige sessão com o **mesmo e-mail confirmado**, resposta única `invalid` para qualquer recusa; não exige o aceite jurídico (vínculo não dá dado; o portão segue valendo) → exceção documentada em `legal_01c.sql`.
  - WhatsApp oficial assistido: `organization_whatsapp_setup` (só provedor `cloud` por CHECK; "Conectado" exige o roteiro completo; nenhuma credencial guardada). Evolution não aparece nem pode ser escolhida.
  - Cadastro autônomo: `/cadastro` (e-mail + senha ≥ 10, sem enumerar contas; criar conta **não** dá acesso a igreja algum). `/convite/[token]` (sem efeito por GET, `no-referrer`, `noindex`); `next` do login aceita `/convite/<43 chars>`.
  - UI: `/platform/igrejas/[id]` ganhou Contrato e Pix, Convite do gestor (link mostrado uma vez + copiar) e WhatsApp oficial.
- **Google: mantido desligado.** Depende do issuer Firebase habilitado pelo operador (AUTH-01C.2) e de login real; nada foi ligado.
- **Roteiro da igreja piloto (admin global):** Igrejas > Nova > salvar; na página da igreja: registrar contrato (plano/valor) > confirmar Pix (referência) > Situação "Ativa" > criar convite do gestor (e-mail dele) e enviar o link > gestor abre o link, cria conta em `/cadastro` (ou entra) e aceita > `/aceite` > `/area`. WhatsApp: acompanhar o roteiro Meta na mesma página; conexão técnica continua com o operador (`docs/operations/wa02-meta-cloud-demo.md`).
- Verificado local: `tsc`, `eslint`, vitest (265 passam; falha só `connect-ai.integration` por falta de Flask, já conhecida), Playwright `commercial-01.spec.ts` 3/3 contra o dev server local. **Não executado:** SQL (migration + testes) e Playwright autenticado — primeira prova é o CI. Se `commercial_launch_01.sql` ou `legal_01c.sql` falhar, corrigir só a função/teste citado.
- Bloqueadores reais para o lançamento: aplicar a migration `20261220…` e `20261221…` no ambiente (operador); publicar versões legais aprovadas (senão ninguém é exigido); confirmação de e-mail do Supabase remoto (se ligada, o cadastro mostra "verifique seu e-mail"; o e-mail precisa de SMTP configurado); `NEXT_PUBLIC`/URL do site não é necessária (o link usa a origem da administração). Sem tocar produção/VPS/Supabase remoto.

## 2026-12-11 · LEGAL 01C · validação final do CI 48845945908

- Inventário SQL passou (132 expostas; 63 definer protegidas; 8 exceções; 59 invoker). Três sinalizadas para revisão, **sem alterar função**: `connect_whatsapp_record_send`/`connect_whatsapp_delivery_status` (migration 20261203200805: executáveis só por `anon`, revogadas de `authenticated`; autorizam pelo hash do token de ingresso da integração; wrappers públicos são SECURITY INVOKER; schema `koinon_private` não é exposto pelo PostgREST: `PGRST_DB_SCHEMAS=public`) e `legal_gate_ok` (só `authenticated`, devolve booleano do próprio aceite). Agora estão na lista de exceções do `legal_01c.sql` com testes de permissão (`has_function_privilege`) e de chamada como `anon` (token inválido não altera nada).
- `phase03b3-auth.spec.ts:85` (timeout 60s): regressão real, não transitória. No screenshot mobile do artefato o banner de cookies (fixo) cobre a navegação inferior, então `Mais` não era clicável. Correção: `playwright.config.ts` parte de um navegador que já escolheu (cookie `s23_consent`, opcionais recusados, versão da política vigente); `legal-01.spec.ts` limpa isso e segue testando o banner. Sem mudar timeout nem asserções.
- Não executado localmente: SQL e Playwright autenticado (precisam da pilha do CI).

## 2026-12-11 · LEGAL 01C · verificação final de segurança (aguarda CI)

- CI `48841045214` (`663e8d1`): `legal_01.sql:140` falhou com `permission denied for function assert_people_manager`: `koinon_private.assert_*` não é executável por `authenticated` (de propósito). Corrigido o teste, sem conceder EXECUTE: usa a operação pública `public.save_communication_template` (negada sem aceite, permitida com aceite).
- Inventário: novo `supabase/tests/legal_01c.sql` (ligado ao CI) classifica em tempo de execução toda função `security definer` exposta (EXECUTE + USAGE no schema) a `anon`/`authenticated`: protegida (helper direto ou indireto por ponto fixo), exceção justificada (aceite, identidade, direitos) ou **falha o teste** listando as funções. Nenhum bypass foi comprovado sem o CI, então **nenhuma função foi alterada**; se o CI listar alguma, corrigir só ela. Matriz de papéis: gestor, colaborador, identidade externa (Firebase sintético, sem habilitar nada) e administrador, sem aceite / desatualizado / válido, com escrita direta negada.
- Contratos para a branch de membros: `docs/design/legal-01c-contracts.md`.
- Não executado localmente: SQL (sem Docker) e pytest (sem Flask). Pendente: resultado do CI; pendências jurídicas e a UI de atendimento seguem como antes.

## 2026-12-11 · LEGAL 01B · identidade canônica e portão de aceite no banco (aguarda CI)

- Falha do CI `48838686613` (`auth-stack-smoke`, `auth_01b1_identity.sql:30`): duas FKs da LEGAL 01 apontavam para `auth.users`. Corrigido **na própria migration** (não aplicada): `legal_acceptances.user_id` e `data_subject_requests.requester_id` → `koinon_private.identities(id)`, `on delete set null`. Teste de identidade: 31 → 33, sem enfraquecer a checagem de `auth.users`.
- Bloqueador comercial: portão no banco via `is_non_anonymous()` + `legal_gate_ok()` (cobre RLS, RPCs, Server Actions e Flask), política restritiva em `connect_messages`; direitos do titular e aceite fora do portão (`my_request_organizations`). Testes SQL novos em `supabase/tests/legal_01.sql` (sem aceite, desatualizado, válido; gestor/colaborador/admin), **não executados localmente** (sem Docker); pytest não executado (Flask não instalado aqui); vitest 18 no portão e Playwright 15 passando.
- Prévia: `/visual-test/aceite` (dev). Incorpora `87e8252`.
- Pendências: RPCs `security definer` sem helper de autorização (inventário); login Google real sem Firebase habilitado; UI de atendimento; todas as pendências jurídicas de `docs/legal/02-…`.

## 2026-12-11 · LEGAL 01 · Privacidade, Termos e Consentimentos (implementado; aguarda CI e aprovação jurídica)

- **BLOQUEADOR COMERCIAL**: barreira de aceite precisa valer também em Server Actions, Flask e acesso direto ao Supabase, preservando páginas legais, `/aceite`, logout e `/meus-dados`, sem enfraquecer RLS; testes: sem aceite, desatualizado, válido, e-mail e Google. Detalhe em `docs/legal/02-…`. Publicado `a8b0c72` (CI `48838686613`).

- Entrega: páginas públicas `/privacidade`, `/termos-de-uso`, `/cookies`, `/exclusao-de-dados` (minutas `draft`, sem vigência), `/aceite` (duas marcações desmarcadas, exigência no servidor para qualquer login), `/meus-dados` (pedidos de titular), banner e central de cookies, migration aditiva `20261220120000_legal_01_acceptance_and_requests.sql` (**não aplicada**), teste SQL `supabase/tests/legal_01.sql` (ligado em `ci.yml`; **não executado localmente**, sem Docker), `tests/legal-01.spec.ts`, `docs/legal/01…06` e `docs/design/legal-01.md`.
- Enquanto `public.legal_document_versions` estiver vazia, **ninguém é exigido**: publicar exige migration própria após aprovação jurídica (`docs/legal/06-…`).
- Pendências para o jurídico/empresa (CNPJ, encarregado, canal público, retenção, bases legais, transferências): `docs/legal/02-pendencias-aprovacao-juridica.md`. **Nenhuma conformidade jurídica é declarada.**
- Limites: barreira de aceite nas portas do Next (não cobre Server Actions nem chamadas diretas ao Supabase); sem UI de atendimento de pedidos; sem canal público; Evolution continua desabilitada; nada tocou a VPS, produção ou Supabase remoto.
- Armadilha: a porta 3000 desta máquina serve o worktree do Codex (`.codex/worktrees/member-experience-01`); `reuseExistingServer` do Playwright o reaproveita e testa o código errado. Use outra porta.

## 2026-12-11 · WA 02B · segunda rodada (run 48810421922: wa-meta ainda reprovada)

- Direct: pause/resume passaram. Sudo: pause/resume falharam: o sudo descarta o ambiente (env_reset) e `docker compose exec -e KOINON_WHATSAPP_OPERATOR_DATABASE_URL` não via a variável. Correção em `wa-meta.sh operator`: o DSN efêmero vai por stdin (builtin `printf`, nunca em argv) para um arquivo 0600 em `/tmp` (tmpfs) do api; o comando o lê, apaga e exporta só dentro do processo do flask. Sem `sudo -E`, sem sudoers. `lock_operator` (trap EXIT, também em falha) volta o papel a nologin/sem senha e remove o arquivo; o fim do comando ainda confirma `rolcanlogin=f`.
- Verificação do papel em `ci/stage.sh`: antes comparava `falsefalse` com `ffalse`; agora é uma expressão booleana única `(not rolcanlogin) and rolpassword is null` = `t`. Novo check: o arquivo do DSN não resta no api.
- Verificado: `bash -n` e `git diff --check`; prova real só no CI `homologation-validation`.


## 2026-12-11 · WA 02B · falhas da validação de homologação corrigidas (aguarda re-execução no CI)

- Run `48800649524` (homologation-validation, `d4f114b`): etapa `wa-meta` reprovada nos jobs direct e sudo. Sem commits posteriores a `d4f114b` na branch.
- Causa 1: `wa-meta.sh operator` usava `psql -U postgres`, que na imagem Supabase não é superusuário; `ALTER ROLE ... NOSUPERUSER` falhava ("Only roles with SUPERUSER..."). Correção: `psql_adm` usa `supabase_admin` (como `restore.sh`).
- Causa 2: verificações do papel `koinon_wa_operator` em `ci/stage.sh` com coluna ambígua (`rolcanlogin`) e leitura de `pg_authid` pelo `postgres`. Correção: colunas qualificadas e consulta como `supabase_admin`.
- Verificado: `bash -n` nos dois scripts e `git diff --check`. Prova real só no workflow `homologation-validation` (branch `homologation/px-06-ci`); não executado localmente. Nada tocou a VPS ou produção.


## 2026-12-11 · WA 02 · validação real e estabilização (5 correções)

- Evidência real sanitizada (homologação em `3601120`, produção intacta, probe WA-META 31 PASS): 11:04 `hello_world` enviado pela Central, recebido e lido; 11:06 resposta do celular recebida pelo webhook real; 11:07 texto personalizado enviado, recebido e lido; banco com provedor `cloud`, ids externos presentes e estados `delivered`/`read`. Sem números, tokens ou nomes.
- Corrigido: (1) rótulo “Recebida (simulada)” só em canal simulado (`inboundLabel`); (2) feedback de envio guiado pelo estado devolvido (`sendFeedback`; API passa a devolver `failure`; 131030 com texto próprio; recusa reinicia a chave de idempotência); (3) `ChannelService.disconnect` fecha localmente vínculo de outro provedor, sem chamar provedor; (4) `wa-meta.sh operator …` com papel `koinon_wa_operator` efêmero (nologin ao fim), com prova no CI; (5) nono dígito investigado: nenhum caminho do código o remove ou acrescenta; hipótese (lista da Meta/wa_id sem o 9) pendente de confirmação pelo operador, query sanitizada em `wa02-meta-cloud-demo.md`.
- Testes de regressão: `backend/tests/test_whatsapp_cloud.py` (rejeição 131030, desconexão cruzada, org/papel, sem provedor), `test_whatsapp_channels.py` (desconexão agora local), `src/domain/whatsapp-center.test.ts`, `src/lib/phone.test.ts`. Nada alterado na VPS/produção; o CI da etapa `wa-meta` ganhou a prova do operador.
- Pendente: confirmar o formato do número de teste (com/sem 9) com o operador; rodar o novo `wa-meta.sh operator` na VPS exige atualizar o checkout (comandos no roteiro de implantação incremental).

## 2026-12-11 · WA 02 aprovada nos testes; roteiro de implantação incremental atualizado

- WA 02 aprovada nos testes automatizados no SHA `36011203656dcf22d8ad1bbfa1877516a56d36d1` (8 jobs verdes nos dois workflows). Nenhuma fase nova iniciada.
- `docs/operations/homologation-incremental-update.md` reescrito para esse alvo: base aceita `b243c41…` (4 migrations pendentes) ou `682d04e…` (1 pendente: `20261219120000_whatsapp_cloud_channel`), bundle `wa02-hml-3601120`, backup `pre-wa02` + `restore-check.sh`, `up.sh`, comparações, reversão por `restore.sh` + `up.sh --no-build`. Nada foi executado na VPS.
- `wa02-meta-cloud-demo.md` passo 8 corrigido: a pessoa sintética usa o telefone do destinatário autorizado (celular cadastrado na Meta), não o número remetente.
- Próximo objetivo (operador): primeiro envio real pela Central.

## 2026-12-11 · WA 02 · Meta Cloud API como provedor da Central (implementado; CI simulado)

- Roteiro, segurança, ambiente `wa-meta` implementado (`deploy/homologation/wa-meta.sh`, `compose.wa-meta.yaml`, `wa-meta/`, `policy-check.py --wa-meta`, etapa de CI `wa-meta`), procedimento do 1º envio pela Central, reversão e limitações: `docs/operations/wa02-meta-cloud-demo.md`. **Nada foi enviado de verdade e nada mudou na VPS/produção/Supabase remoto.**
- Backend: `whatsapp_providers/cloud.py` (reusa `CloudWhatsAppProvider` e `CredentialCipher` da Sprint 03; id externo = `phone_number_id` cadastrado pelo operador), `ChannelService.send_template`/janela de 24 h (`outside_window`), rotas de modelos e webhook Meta (GET desafio + POST `X-Hub-Signature-256` sobre o corpo original; igreja vem do canal, nunca do payload; 404 se o provedor ativo não for `cloud`). Flags: `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=cloud` + `KOINON_WHATSAPP_CLOUD_ENABLED` (padrão false); sem fallback entre provedores.
- SQL: migration aditiva `20261219120000_whatsapp_cloud_channel.sql` (6 funções do gateway; pausa global/por número bloqueia) e teste `supabase/tests/whatsapp_cloud_channel.sql` (ligado em `ci.yml` e na etapa de suítes da homologação). **Não executado localmente (sem Docker): a primeira execução é o CI.**
- UI da Central: aviso de API oficial, seletor Modelo aprovado/Texto livre, pré-visualização com lacunas, confirmação, erros claros; BFF só expõe `templates` e `template-messages`.
- Verificado local: pytest backend (todos passam, exceto `test_ai_gateway::test_rulebook…`, que já falhava antes e não é da tarefa), ruff e mypy do app limpos; vitest 28/28 nos arquivos tocados, tsc e eslint limpos. 24 testes novos em `backend/tests/test_whatsapp_cloud.py`.
- Evidência real (fora da Central, operador, `backend/tools/cloud_send_once.py --text`): Test Number, qualidade GREEN, accepted (id …RENCNwA=), mensagem chegou ao celular. Registrada na doc sem token nem telefone.
- Pendente: 1º envio real PELA CENTRAL (operador, roteiro acima), termo de ciência de riscos da Evolution, seleção de provedor por igreja, onboarding assistido da Meta.

## 2026-12-11 · WA 01 · Diagnóstico do pareamento Evolution e roteiro Meta (doc + ferramenta manual)

- `docs/operations/wa01-first-real-demo.md`: pesquisa pública sobre Evolution 2.3.8/Baileys rc.9 (sem correção documentada; 2.4.0-rc exige licença e é só validação; hipótese `companion_reg_refresh` de baixa confiança; fork de terceiro e import de sessão rejeitados), verificação somente leitura, procedimento isolado com backup/rollback se surgir versão legítima.
- Meta: o adaptador `CloudWhatsAppProvider` existe, mas é da Sprint 03 (outbox + worker + RabbitMQ) e **não é provedor da Central** (`whatsapp_providers/` só tem Evolution e Mock). Nova ferramenta manual `backend/tools/cloud_send_once.py` (+ 2 testes) para um envio único com o número de teste oficial; nunca executada contra a Meta.
- Prova CI do perfil WA-LAB (commit `0d01b02`, run 48770058617): validate direct/sudo verdes; update sudo verde (resultado final dos demais no run).

## 2026-12-11 · WA 01 · Perfil WA-LAB (laboratório Evolution) implementado, aguardando prova no CI

- Aprovado pelo usuário: overlay opcional + modo `--wa-lab` da política + etapa de CI. **Nada foi executado na VPS.** Evolution do laboratório já tem `CORS_ORIGIN=http://127.0.0.1:18080` (não alterar); `KOINON_EVOLUTION_ORIGIN` usa essa origem e `BASE_URL` é independente (`http://wa-gw:9100`).
- Arquivos novos em `deploy/homologation/`: `compose.wa-lab.yaml` (portão `wa-gw`, redes internas `wa-api`/`wa-lab`, ajuste de ambiente da api), `wa-lab/Caddyfile` (porta 9000: só `POST` do webhook ≤ 1 MB para `api:8000`; porta 9100: só as 7 operações do adaptador para `evolution-lab:8080`; sem registro de acesso), `wa-lab/probe.mjs`, `wa-lab.sh` (`status|check|on|probe|off`), `env/wa-lab.env.example` (segredos em `config/wa-lab.env`, modo 600), `ci/evolution-stub.mjs` (dublê só do CI). Alterados: `lib.sh` (`dc` aceita `HML_WA_LAB=1` apenas por comando; `guard_identity` recusa a variável herdada), `policy-check.py` (`--wa-lab`, `--wa-caddy`), `policy-selftest.py` (70 mutações), `ci/stage.sh` (etapa `wa-lab`), workflow (passos `walab` e `verify-security` de novo depois). `compose.yaml` e a política padrão **não mudaram**; a política padrão reprova o overlay.
- A Evolution nunca entra na mesma rede da api (rede não limita caminhos): o portão é o único elo. `off` desconecta a Evolution sem tocá-la, remove portão e redes `wa-*` e recria a api em Mock. A porta `HML_EDGE_PORT` só é lida.
- Verificado localmente: `bash -n` dos scripts; política e selftest (70 mutações, 0 falhas) sobre um Compose aproximado (sem Docker). **Pendente: a prova no CI** (Compose real, Caddy real, rede interna real). Pendente na VPS (usuário): atualizar a homologação, criar `wa-lab.env`, `wa-lab.sh check|on|probe`, parear/enviar com o número de teste (`docs/operations/wa01-evolution-lab.md`, Fases 4 e 5). Caveat: a Evolution pode recusar webhook para nome interno sem ponto.
- Continua pendente: termo de ciência de riscos versionado, onboarding assistido da Meta, seletor de provedor por igreja.

## 2026-12-11 · Prova da atualização incremental da homologação (PX 06) + início da WA 01

- **Prova concluída** (workflow `homologation-validation`, run 48757140222, commit `682d04e`, ramo CI-only `homologation/px-06-ci`): `validate` direct e sudo (umask 077) e `update` direct e sudo, todos verdes. `update` instala `b243c41292ca`, cria marcadores (+ Mock/histórico pela UI no modo direct), faz backup lógico + `restore-check`, para a pilha (`down.sh` sem `--purge`), roda o `up.sh` real do alvo e verifica: só as 3 migrations pendentes, seed não repetido, segredos/volumes/credenciais idênticos, só api/web reconstruídas, impressão digital das 88 tabelas idêntica (a única exceção esperada é uma linha de auditoria do re-registro do emissor), fluxos PX 06 pela borda, e **reversão** (`restore.sh` + commit base + `up.sh --no-build`) com dados idênticos. Evidência nos artefatos `homologation-update-evidence-{direct,sudo}`.
- Defeitos achados e corrigidos na ferramenta (não no produto): `restore.sh` agora roda como `supabase_admin` (o `postgres` do Supabase não é superusuário), recria o banco com o mesmo dono, e o backup guarda seu próprio `fingerprint.sql`. Procedimento com comandos SCP/SSH: `docs/operations/homologation-incremental-update.md`.
- **Pendência de integração:** o prefixo `20261217120000` colide entre PX 06 (`px06_platform_membership_by_email`) e ME 01 (`member_experience_01`, ref remota `feature/member-experience-01`). O `up.sh` chaveia por nome (sem efeito local), o Supabase CLI por versão. Nada foi renumerado nem alterado na branch do Codex; decidir antes do merge conjunto.
- Pendência: 4 vulnerabilidades altas da cadeia Firebase (`docs/reviews/px-06-npm-audit.md`). Não aplicado na VPS: o procedimento aguarda você executar os comandos.
- **WA 01 (início):** o adaptador Evolution 2.3.8, `ChannelService`, Mock, consentimento (`PostgresRecipientPolicy`), idempotência e Central já existiam. Faltava receber eventos: adicionada a rota `POST /api/v1/communication/whatsapp/evolution/webhook` (segredo compartilhado em header, comparação em tempo constante, tenant resolvido pelo canal, resposta uniforme) e o registro do webhook na criação do canal (`KOINON_EVOLUTION_WEBHOOK_URL`; falha marca o canal `failed`). Testes: `backend/tests/test_whatsapp_evolution_webhook.py` (125 testes de WhatsApp passam; ruff e mypy limpos). Tudo segue desligado por padrão; nada tocou VPS, produção ou número real.
- Decisão registrada (usuário): três provedores independentes (Mock, Meta Cloud oficial, Evolution não oficial), sem fallback automático; Evolution exige termo de ciência de riscos versionado/persistido/auditável (**não implementado ainda**); onboarding Meta assistido (**não implementado**). Próximo: laboratório Evolution isolado com número de teste exclusivo (exige VPS e celular: comandos serão entregues ao usuário).

## 2026-12-11 · PX 06 · Estabilização do produto (`launch/px-06-stabilization`, publicada só para o CI)

- Base: `homologation/aud-02-integration-ci` (versão instalada na homologação). Relatório: `docs/reviews/px-06-stabilization.md`; npm audit: `docs/reviews/px-06-npm-audit.md`. Produção, homologação instalada, Área do Membro e provedores reais não foram tocados; nada foi mesclado.
- Feito: login por papel (admin global → `/platform`), vínculo por e-mail sem UUID, formulários da plataforma sem tela de erro (e sem perder o digitado), auditoria em português; telefone único (TS + SQL) opcional; Connect conversacional (variações, opções de congregação, telefone opcional com aviso, arquivar conversa); ficha mostra aptidão para WhatsApp e o motivo; Central explica o vazio; excluir/arquivar automação preservando histórico (pendentes canceladas, nunca enviadas); navegação por papel; "Concluir acompanhamento"; Gunicorn `--no-control-socket` (teste da imagem agora roda `--read-only`); npm audit triado (cross-spawn/minimatch corrigidos; cadeia `firebase` adiada).
- Migrations novas (aditivas, em ordem): `20261217120000_px06_platform_membership_by_email`, `20261217130000_px06_people_phone_connect`, `20261217140000_px06_automation_remove`. Nenhuma foi aplicada fora do banco descartável do CI. Elas patcham as definições instaladas via `pg_get_functiondef`; funções privadas novas usam `current_identity_id()`, nunca `auth.uid()`.
- Testes: SQL `px06_platform_membership|phone_connect|automation_remove`, Playwright `px06-access|px06-people-connect` e Vitest correspondentes (ver relatório, seção 5). `npm test` local tem 1 falha de ambiente pré-existente (`connect-ai.integration.test.ts` precisa do venv Python). Sem Docker local: SQL e Playwright só no CI.
- Pendente: painel dedicado do colaborador; revisão de estados vazio/carregando/erro em todas as telas e capturas 320/390/768/desktop; convites seguros; `firebase` 13.x antes de ligar login social. Atualizar a homologação só com autorização, pelo procedimento da seção 7 do relatório.
- Cuidado: a branch local privada `homologation/aud-02-integration` (docs privados da VPS) nunca vai ao GitHub; este HANDOFF é a versão sanitizada.
## 2026-12-11 · Congelamento para lançamento: ME 03B e tour do gestor

- Correção e plano de integração em `docs/design/member-experience-launch-finalization.md`. O CI `48832678780` teve `quality`, `isolated-sql` e `infrastructure` verdes; `auth-stack-smoke` falhou no seletor duplicado `Visitante Alfa Dois` do teste ME 02. O seletor foi limitado à região de identidade. A marca aprovada agora tem fundo verde profundo nos cabeçalhos claros, sem modificar o PNG.
- O componente `MemberProductTour` da ME 02 também atende gestor: passos curtos sobre links reais de Pessoas, Cuidado Pastoral, Jornadas, Automações, Comunicação e Connect apenas quando habilitado. A migration `20261221120517_manager_product_tour.sql` grava progresso na tabela existente por identidade, igreja e versão, com autorização de gestor na RPC. Reinício voluntário fica no menu da conta. SQL e Playwright autenticado foram ampliados; a prévia sintética `?view=manager-tour` usa o mesmo componente e os mesmos links.
- Build, typecheck, ESLint direcionado, Playwright local do tour em 320/390/1440 e capturas novas passaram. Capturas em `docs/evidence/member-experience-launch/`. O teste SQL e a regressão autenticada da nova migration dependem do próximo CI. Não houve merge, deploy, alteração da branch comercial ou ME 04.
- A branch comercial consultada estava em `7a74902`, com LEGAL 01C ativo como contrato e migrations concorrentes em `20261217120000` e `20261219120000`. Não mesclar enquanto os contratos estiverem mudando. Após congelamento, conferir migrations aplicadas, ordenar arquivos sem renomear versões já aplicadas, preservar identidade canônica, portão LEGAL e ajustes de consentimento no `area-shell-client.tsx`; testar em banco descartável antes de qualquer publicação.

## 2026-12-11 · ME 03B, identidade oficial e experiência final

- Entrega visual sobre o checkpoint aprovado `35a5497`, na branch `feature/member-experience-01`. Relatório de decisões, aceite e limites: `docs/design/member-experience-03b-final.md`. As capturas finais estão em `docs/evidence/member-experience-03b/final/`; a prévia dev-only em `/visual-test/member-experience-03` tem Home, Avisos, detalhe, notificações, perfil, gestor, Splash, skeletons e tour com dados sintéticos.
- O PNG oficial do Bom Pastor substitui o símbolo de infinito no componente `Brand`, nos ícones, no Shell, no tour e no Splash. Login, recuperação, convite, página pública, demonstração, sidebar do gestor e administração global usam a marca compartilhada. Home/Avisos/detalhe/notificações/perfil da prévia e das rotas reais compartilham os componentes de apresentação.
- `MemberSplash` reproduz uma vez por sessão sem espera artificial; `MemberSkeleton` cobre cinco rotas via `loading.tsx`; ambos respeitam movimento reduzido. Gestor: editor e prévia compartilhados, horário de Brasília convertido para UTC na ação existente e confirmação em diálogo. Sem mudanças em Auth, RPC, RLS, migration, backend ou branch comercial.
- Verificação local: build, typecheck, ESLint direcionado, Vitest da conversão de data (2/2) e Chromium em 320/390/768/1440 (36 combinações, sem overflow/erro de página). As ações autenticadas da ME 03 tiveram CI verde antes do redesign (`48764761962`); verificar o novo CI desta entrega para regressão de interação. Aparelho real, leitor de tela e teclado virtual não verificados.
- Integração comercial: revisar colisões de prefixo `20261217120000` e `20261219120000` sem renomear migrations já aplicadas, preservar o contrato Auth único da ME 01 e reconciliar `Brand`/ícones/estilos no merge. Não iniciar ME 04 nem deploy. **GO para avaliação visual; NO-GO para publicação comercial** pelos bloqueios operacionais registrados na ME 01–03 e teste em dispositivo real.

## 2026-12-11 · ME 03B, checkpoint visual pendente de aprovação

- Shell e Home do membro redesenhados nos componentes compartilhados `CommunityShell` e `CommunityHomeView`; a fixture ME 03 renderiza ambos. Detalhes e limites em `docs/design/member-experience-03b-checkpoint.md`; capturas 390/1440 em `docs/evidence/member-experience-03b/`.
- Typecheck, ESLint e verificação Playwright local em 320/390/1440 passaram sem overflow; navegação mobile para Avisos funcionou. CI do redesign e aparelho real pendentes. Preview em `/visual-test/member-experience-03?view=home` no servidor `next dev` local. Parar para avaliação antes de alterar Avisos, Notificações, Perfil ou Product Tour.

## 2026-12-11 · Member Experience 03 (`feature/member-experience-01`)

- Relatório e aceite em `docs/design/member-experience-03.md`; 28 capturas autenticadas sintéticas em `docs/evidence/member-experience-03/authenticated/`. Entregues editor e prévia pastoral, publicação/arquivo auditados, audiência por igreja/congregação, Home e lista de avisos, detalhe, central interna com contador, leitura individual/geral, paginação e estados de indisponibilidade. Sem envio externo ou fan-out.
- [CI final `48764761962`](https://github.com/FelipeAlves4/koinon/actions/runs/48764761962) em `7681060`: quatro jobs verdes. Playwright ME 03 2/2, ME 02 1/1, ME 01 2/2; SQL ME 03 e corrida de publicação passaram. A correção final do foco após fechar o tour foi validada. Capturas de manager 320, avisos 390 e notificações 390 revisadas; demais tamanhos foram gerados por teste autenticado.
- **Checkpoint de avaliação visual:** servidor `next dev --hostname 0.0.0.0` na porta 3000; `/visual-test/member-experience-03?view=manager` (gestor) e `?view=home` (membro), com links para editor, prévia, avisos, detalhe, notificações e perfil. Dados sintéticos, sem persistência; essa rota só existe em desenvolvimento. Celular na mesma rede: IP local atual `192.168.18.22`, que pode mudar. O runtime autenticado local não está disponível neste host sem Docker/PostgreSQL. O CI validou os fluxos reais em pilha descartável.
- **Integração pendente:** colisão preexistente `20261217120000` entre ME 01 e PX 06; a branch comercial também usa `20261219120000`, portanto conferir o arquivo concorrente antes do merge. Não renomear migrations já aplicadas nem mesclar branches agora. Preservar o contrato único de identidade/Auth da ME 01 na frente comercial. Nenhum merge, deploy, migration remota, ME 04 ou redesign. **GO apenas para avaliação visual; NO-GO comercial** até os bloqueios da ME 01 e revisão de integração/aparelho real.

## 2026-12-11 · Member Experience 02 (`feature/member-experience-01`)

- Base ME 01 preservada (`b63eb79`, `c6e23c3`, CI `48703314730`). Relatório e critérios em `docs/design/member-experience-02.md`; capturas em `docs/evidence/member-experience-02/` (11 de fixture dev e 14 autenticadas sintéticas). Nenhum merge, deploy, migration remota, Firebase, ME 03/04 ou alteração na branch PX 06.
- Entregue: Shell editorial mobile-first com igreja ativa e troca autorizada, Início/Perfil como navegação progressiva, Home sem conteúdo inventado, Perfil com DTO próprio e ações de conta existentes, estados de acesso/erro/carregamento e tour contextual de quatro passos. A migration aditiva guarda progresso versionado por identidade com RLS de leitura própria e escrita por RPC que exige acesso de membro ativo.
- [CI final `48712750299`](https://github.com/FelipeAlves4/koinon/actions/runs/48712750299) no commit `300c943`: `quality`, `isolated-sql`, `auth-stack-smoke` e `infrastructure` verdes. Vitest 194/194; typecheck, lint e build verdes; SQL ME 02 com rollback, Playwright autenticado ME 02 1/1 e regressão ME 01 2/2 passaram. O E2E valida tour, retorno de foco no Escape, troca de igreja, revogação, logout e Home/Perfil sem overflow a 320/390/768/1280/1600. Capturas autenticadas revisadas em Home/Perfil 390 e Perfil 320/1280; a primeira tentativa capturava o loading e foi corrigida com espera pelo título.
- Local: teste visual 1/1, typecheck/lint/build passaram; Vitest 192 passaram e uma suíte de integração Flask não iniciou sem a dependência local (passou no CI). Contraste dos pares principais 13,22:1, 6,06:1 e 6,40:1. Zoom automatizado é CSS; aparelho físico, teclado virtual, leitor de tela e expiração temporal de token seguem sem prova específica.
- **GO técnico para revisão da ME 03; NO-GO para publicação** pelos bloqueios da ME 01: política de titularidade, menores, limites do Auth e teste em dispositivo real. Na futura integração com PX 06, revisar conflitos de `ci.yml`, estilos, layout e autenticação sem mesclar as branches automaticamente.

## 2026-12-10 · Member Experience 01 (`feature/member-experience-01`)

- Base aprovada `167b372`. Plano conceitual `docs/design/member-experience-roadmap.md`; implementação e matriz de evidência `docs/design/member-experience-01.md`.
- Convite revogável por igreja, conta Supabase Auth SSR, solicitação sem autoaprovação, revisão humana, vínculo People aprovado, revogação e comunidade mínima com seleção de igreja. Migrations somente versionadas para banco descartável; Firebase não habilitado. `/area` e `/platform` preservados.
- Referências Blinkist, Revolut, Klarna e Stoic recebidas e decisões extraídas no roadmap. Protótipo dev-only capturado em 320/390/768/1280 com dados sintéticos em `docs/evidence/member-experience-01/`.
- [CI final `48703314730`](https://github.com/FelipeAlves4/koinon/actions/runs/48703314730) em `b63eb79`: quatro jobs verdes (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`). SQL de ME 01 e corrida de aprovação passaram; Playwright autenticado ME 01 2/2, incluindo login após convite, aprovação, revogação e recuperação. Protótipo visual local 320/390/768/1280 sem overflow. O teste aguarda a navegação completa antes de preencher e a conclusão observável das ações do gestor.
- **GO técnico da ME 01 para revisão humana da próxima fase; ME 02 não iniciada. NO-GO para publicação** até política operacional de titularidade/menores, revisão de limites do Auth e dispositivo real. Relatório em `docs/design/member-experience-01.md`. Sem deploy, merge, banco remoto ou VPS.

## 2026-12-10 · Pre-Launch Remediation 01 (`launch/pre-launch-remediation-01`)

- Base `18f7d3f`, relatório independente `review/pre-launch-technical-01` @ `9857ff3`. Escopo A2/A3/A4 apenas. Relatório: `docs/reviews/pre-launch-remediation-01.md`.
- Migration aditiva distingue criação/repetição de jornada sob trava por chave; cadastro manual verifica contato e insere sob trava por organização compartilhada com Forms; navegação do Perfil atualiza `aria-current` e o teste não ignora falha. Sem UNIQUE de contato e sem mesclar registros.
- Testes locais direcionados: 15 Vitest passaram e lint dos arquivos TS alterados passou; typecheck local bloqueado por `qrcode-generator` ausente no `node_modules` deste host. [CI do código `91dcff8`](https://github.com/FelipeAlves4/koinon/actions/runs/48609742012): quatro jobs verdes (`isolated-sql`, `quality`, `infrastructure`, `auth-stack-smoke`), incluindo typecheck, build, E2E autenticado, axe e SQL em banco descartável. As corridas provaram no PostgreSQL uma jornada/tarefa com `created` + `idempotent_retry` e uma pessoa com `saved` + `duplicate`. GO para validação humana da remediação; NO-GO comercial permanece. Nenhuma migration remota, merge, PR ou deploy.

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-10 · AUD-02 · Fase 1B · validação da infraestrutura no CI (concluída, verde)

- Relatório: `docs/operations/homologation-ci-validation.md`. Run de referência verde: https://github.com/FelipeAlves4/koinon/actions/runs/48649397782 (71 verificações, 0 reprovações, sonda de Auth integral, Playwright 9/9, teardown limpo).
- Workflow dedicado `.github/workflows/homologation-validation.yml` + `deploy/homologation/ci/`; usa os scripts reais (`init.sh`, `up.sh`, `status.sh`, `down.sh`). Os 4 jobs do `ci.yml` não foram tocados.
- Publicação: **somente** `homologation/aud-02-integration-ci` (histórico reescrito sem IP/host/fingerprint da VPS; repositório público). A branch local `homologation/aud-02-integration` NUNCA vai ao GitHub; cada commit é aplicado nas duas com cherry-pick.
- Defeitos reais corrigidos na infraestrutura:
  - modos executáveis dos scripts e `policy-check` com nomes renderizados;
  - `roles.sql` alterava um papel inexistente;
  - falso positivo do preflight em comentários;
  - chave `oct` HS256 só de verificação no GoTrue (o admin dava 403);
  - sonda HTTP no lugar do healthcheck do PostgREST;
  - `pki-export`/`pki-public` (o app lê só o `root.crt`, sem a chave privada da CA);
  - emissor registrado em `identity_issuers`;
  - **`GOTRUE_JWT_ISSUER`**: sem ele os tokens saíam sem `iss` e todo usuário caía em "Acesso pendente".
- Decisão: **GO condicionado para a fase 2** (exige autorização explícita; começa pelo inventário somente leitura da VPS, seção 12 do relatório). NO-GO para fase 3, PX 06, deploy, merge, imagens publicadas e provedores reais.
- Próximo passo: aguardar a decisão do responsável. Nada foi feito na VPS.

## 2026-12-10 · AUD-02 · integração com a remediação do Codex e revisão estática (branch local `homologation/aud-02-integration`, não enviada)

- Base `167b372` (`launch/pre-launch-remediation-01`) + merge de `homologation/aud-02-local` (`a1396bb`); sem conflitos, branches de origem intactas. Migration `20261216120000_pre_launch_remediation_01.sql` incluída; `up.sh` só a aplica no banco descartável e confere as duas funções novas.
- Revisão estática: `docs/operations/homologation-integration-review.md` (contratos conferidos, problemas, estratégia de build, não comprovado, checklist da 1ª execução). Corrigidos: flag de simulação no `web`, proxy count 1, `psql` por TCP, `down.sh --purge-files` sem `rm -r`, checagem de Funnel do Tailscale. Roteiro humano atualizado (passos 10 e 16 a 19).
- Build: recomendado B (Actions, imagens privadas) como alvo, não autorizado nem implementado (a chave anon entra no bundle em build); 1ª execução usaria A com salvaguardas. Nada foi executado; nada homologado. Fases 2 e 3 bloqueadas.

## 2026-12-10 · AUD-02 · VPS fase 1 · infraestrutura `koinon-hml` preparada (local, não executada)

- Autorizada só a fase 1. Arquivos em `deploy/homologation/` (Compose isolado, Caddyfile, scripts preflight/init/up/status/down, `policy-check.py` + autoteste) e `docs/operations/vps-homologation-phase1.md`. Nada tocou a VPS; sem Tailscale, firewall, publicação ou migrations remotas.
- Validado: `bash -n`, py_compile, política do Compose (js-yaml), autoteste 32/32 mutações reprovadas, geração de segredos/JWT. **Não rodou:** Docker (ausente no PC): `compose config`, build, subida, seed. Não afirmar homologado.
- Portas finais **não** definidas (`HML_EDGE_PORT` em branco) até o inventário completo do Docker. Fases 2 e 3 bloqueadas até nova autorização (requisitos na seção 8 do documento).

## 2026-12-10 · AUD-02 · ambiente de homologação local (branch local `homologation/aud-02-local`, de `18f7d3f`, não enviada)

- Pedido: preparar ambiente seguro para Felipe testar no PC e no Android (Galaxy A17). Guia completo: `docs/operations/local-homologation.md`; scripts em `scripts/homologation/` (`check.ps1` só lê, `start.ps1`, `stop.ps1 [-Reset]`, `firewall.ps1 -Open|-Close`, `seed-church.sql`, `roles.sql`). Não altera `src/`, backend, migrations nem flags; PX 06 não iniciada.
- **Impedimento:** Docker não está instalado (o Supabase local do CI roda em contêineres); Felipe precisa instalá-lo (guia, seção 2). Por isso `supabase start`, as contas, o `seed-church.sql`, o Flask e o login **não foram executados**. Verificado: `check.ps1` (executado), sintaxe dos 5 `.ps1` (0 erros), `npm run build` e `next start` em 127.0.0.1 sem Supabase (páginas públicas 200, `/area` 307, fixtures 404).
- Decisões: build de produção + proxy TLS descartável (a regra de Supabase em http só no dev foi mantida); só a porta 3000 é exposta (regra de firewall Privada/LocalSubnet; app ligado ao IP da LAN); `KOINON_APP_ORIGIN` vazio de propósito (CSRF compara Origin com Host); estado e senhas em `%USERPROFILE%\.koinon-homologacao` (fora do repositório e do OneDrive); Redis/RabbitMQ/Celery dispensados.
- Correção (revisão independente do Codex): a inserção repetida na mesma jornada é idempotente, mas o feedback ao usuário é incorreto; não tratar como "recusa comprovada pelo banco". O texto antigo ainda existe em `docs/design/product-experience-05.md` (branch PX 05 aprovada, não alterada aqui). Análise de alternativa na VPS: `docs/operations/vps-homologation-feasibility.md` (só planejamento; VPS não acessada).
- Pendente: Felipe instalar Docker e rodar o roteiro; reportar falhas do seed (se houver); a validação humana **não** foi feita. Aguardar o feedback dele antes de definir a PX 06.

## 2026-12-10 · Product Experience 05 · Desempenho, acessibilidade e confiabilidade (branch `launch/product-experience-05`)

- Base `31cf3f0` (PX 04). Documento: `docs/design/product-experience-05.md`; evidências `docs/evidence/product-experience-05/`. Só interface, testes e CI; sem backend, auth, RLS, migrations, consentimento, flags, PR ou merge.
- Entregue: medição de produção autenticada (`scripts/ux/perf-measure.mjs` + proxy TLS descartável, porque o app recusa Supabase http em produção), CLS da Central 0,156 → 0,054 e do Connect 0,255 → 0,012 (mobile limitado), gráficos da demo lazy, texto < 14 px em rotas autenticadas 164 → 29 (390 px), axe autenticado (67 varreduras; 49 sérios → 0 após correções, portão `KOINON_AXE_GATE=true` no CI), 10 testes determinísticos de pareamento/polling, módulo desligado em E2E, teclado e Perfil `:target`, reduced motion e reflow, jornadas persistidas contra o banco descartável, roteiro de aparelho (itens 18–23).
- Aprendizados: (1) servidor `next start` deixado na porta 3000 é reaproveitado pelo Playwright e quebra o login: encerrar sempre; (2) `/visual-test/*` dá 404 em produção; (3) a instalação do Chromium no runner falhou duas vezes (agora com 3 tentativas); (4) um monitor `gh run watch` morre com 503 da API: consultar `gh api` direto.
- **CI final `48595699183`: quatro jobs verdes** (commit `fa7817d`). Axe autenticado: 69 varreduras, 0 violações (portão ligado). Jornadas persistidas: 3/3. Alvos de toque 100% (146/146 a 390 px), sem overflow, CLS máx. 0,054.
- **Não provado:** aparelho físico, leitor de tela, zoom real, teclado virtual, INP/dados de campo, texto exato do alerta de duplicidade, demo pública pesada (PX 06), hex em `globals.css`.
- Próxima ação: GO condicional para PX 06 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 04 · Experiência operacional (branch `launch/product-experience-04`)

- Base `02d760f` (PX 03). Documento: `docs/design/product-experience-04.md`; evidências `docs/evidence/product-experience-04/`. Só interface; sem backend, auth, RLS, consentimento, ChannelService, flags, PR ou merge.
- Entregue: cadastro rápido de visitante (abre direto da Visão geral, 3 campos, confirmação, "cadastrar outro", sem consentimento), Perfil por seção no celular via `:target`/`:has()` (2677 → 844 px), jornadas personalizadas por etapa no celular, feedback na seleção de destinatários, texto operacional 14 px, 9 capturas autenticadas da Central, `tests/px04-auth-flows.spec.ts` no CI.
- **CI `48554277569`: quatro jobs verdes.** Alvos ≥ 44 px 100% (144/144 a 390), sem overflow, axe 0 achados em 16 rotas de fixture/demo.
- **Não provado:** aparelho real, jornadas com dados persistidos, expiração do QR e cancelamento do polling, texto < 14 px restante (164). PX-025 adiado por decisão registrada.
- Próxima ação: GO condicional para PX 05 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 03 · Workspace e Mobile First (branch `launch/product-experience-03`)

- Base `0e04dc6` (PX 02). Documento: `docs/design/product-experience-03.md`; evidências `docs/evidence/product-experience-03/`; roteiro de aparelho `docs/design/mobile-device-test-script.md`. Só frontend; sem PR, merge ou deploy.
- Entregue: barra inferior Início/Pessoas/Cuidado/Mais (Mais abre o menu completo, Connect só com a flag existente), demo com Mais e cabeçalho compacto, Visão geral compacta, Cuidado legado em lista por etapa no celular (mesmos dados e `moveCareJourney`), Perfil com barra de seções fixa, pareamento em folha inferior, proteção de largura em `platform-acessos`, `h2`/região rolável no demo. Testes: `tests/mobile-navigation.spec.ts` (16), testes antigos atualizados de "Abrir navegação" para "Mais", `ci.yml` roda o spec novo e o job tem 30 min.
- **CI `48540541247`: quatro jobs verdes.** Alvos ≥ 44 px em `/area` a 320/390: 100% (mantido); `platform-acessos` sem overflow em 7 larguras; Perfil 2677 px a 390 (−8%).
- **Não provado:** aparelho real/iOS/teclado virtual, pareamento autenticado (conexão já pareada no setup), axe após mudanças, causa exata do overflow de `platform-acessos`. Textos < 14 px subiram (206). Jornadas personalizadas do Cuidado sem composição própria.
- Próxima ação: GO para PX 04 quando o usuário autorizar; não iniciada.

## 2026-12-10 · Product Experience 02 · Design System (branch `launch/product-experience-02`)

- Base `c8586b2` (PX 01 + AUD-01). Documento: `docs/design/product-experience-02.md`; evidências `docs/evidence/product-experience-02/`. Só camada visual (sem backend, RLS, migrations, auth, flags, consentimento, provedores). Sem PR, merge ou deploy.
- Entregue: `src/app/design-system.css` (tokens semânticos `--k-*`, escala tipográfica, alturas 40/44, foco `#916a27`, borda de controle ≥ 3:1); `ui/tabs.tsx` (`Tabs`, `SectionNav`, adotados na Central, Cuidado e Perfil), `ui/field.tsx`, `ui/feedback.tsx` (`StateMessage`), `Button loading`, `Dialog` que devolve o foco; correções de largura e de alturas que sobrepunham o padrão.
- **CI `48468378836`: quatro jobs verdes.** Mesmo teste e dados, antes (`48461642539`) → depois: alvos ≥ 44 px em `/area` a 390 px **33,3% → 100%** (147/147); campos < 16 px 13/13 → 0/13; textos < 12 px 94 → 10; sem rolagem lateral em `/area`. `design-system.spec.ts` (13) e `ui.test.tsx` (15) novos; `npm run build` local ok.
- **Não atingido / não provado:** texto operacional ≥ 14 px (195/379 ainda abaixo); `globals.css` com 213 hex não migrado; zoom do iOS não testado em aparelho; axe igual ao antes (2 achados do demo); Kanban do Cuidado ainda corta texto; `platform-acessos` com rolagem lateral a 390 px. Vi 9 imagens (pares antes/depois da Central, Perfil, Cuidado, Pessoas, Visão geral).
- Próxima ação: GO para PX 03 (navegação e mobile first) quando o usuário autorizar. Não iniciada.

## 2026-12-09 · Product Experience 01 · Auditoria UX/UI (branch `launch/product-experience-01`)

- Base `79fe28b`. Fase só de diagnóstico: sem redesign, sem mudança funcional. Documentos: `docs/design/product-experience-01-audit.md`, `product-experience-backlog.md` (20 problemas PX-001..020 com severidade, causa e critério), `product-experience-roadmap.md` (AUD-01, PX 02 a 06). Evidências: `docs/evidence/product-experience-01/` (48 imagens, `metrics-lab.json`, `axe.json`).
- **Rodou de verdade:** `next dev` local com dados sintéticos; 147 capturas (21 rotas × 7 larguras), todas 200 e sem erro de console; sonda de overflow/alvos/fontes/contraste; axe-core (instalado fora do repositório) em 15 rotas × 2 larguras (2 achados); jornada do cadastro de visitante e da Central simulada (320/390/1440). Vistas por mim: 9 imagens; as outras só por métrica.
- **Achados principais:** overflow em `/demo/admin` (320-390); aba "Atividade" da Central cortada em ≤ 430; botões 34 px e campos 39 px (alvos < 44 px); campos 14 px (zoom no iOS, não testado); foco não volta ao disparador do diálogo; região rolável sem foco (axe); tokens: 163 hex distintos. Nenhum P0 nas telas inspecionadas.
- **Não feito:** telas autenticadas reais (`/area/*`, `/platform/*`, perfil, editor de jornadas) não rodam sem Supabase local (AUD-01 no CI); desempenho **não medido** (só dev server); sem aparelho real, teclado virtual, leitor de tela ou zoom 200%; Mensagens/Atividade da Central com dados não capturadas; sem alegação de conformidade WCAG.
- Código tocado: só o fixture dev `src/app/visual-test/central/` (404 em produção, API falsa em memória). Workflows não têm deploy; push só em `launch/product-experience-01`.
- **AUD-01 feito:** `tests/product-experience-audit.spec.ts` (só observação, `KOINON_PX_AUDIT=true`) no job `auth-stack-smoke`; run `48457760706`, 4 jobs verdes, artefato `px-audit-authenticated` (14 dias) e cópia em `docs/evidence/product-experience-01/authenticated/`. 77 páginas reais (11 rotas × 7 larguras), todas 200, 0 overflow, 0 erro de console; vi 8 imagens. Novos itens PX-021..025 (abas cortadas repetidas, Cuidado e Perfil no celular). Não coberto: `/platform/*`, desempenho (dev server), aparelho real.
- Próxima ação: decidir o GO para PX 02. Sem merge nem deploy.

## 2026-12-09 · WhatsApp Communication Center 02 (branch `launch/whatsapp-communication-center-02`)

- Base `d02cb22` (Foundation 01B aprovada). Documento: `docs/design/whatsapp-communication-center-02.md`. Tudo simulado/local; sem VPS, Evolution real, migration remota, deploy ou merge.
- Entregue em quatro blocos (commits incrementais): A) migration `20261215120000_whatsapp_communication_center.sql` (Mock persistente, fingerprint HMAC versionado com 409, linha do tempo, política de destinatário sobre `ineligibility`, listagens/resumo, reconciliação com `skip locked`, tarefa Celery beat + CLI); B) blueprint Flask + BFF Next com allowlist/CSRF/no-store; C) UI em `/area/comunicacao/central`; D) testes SQL, pytest com PostgreSQL, Vitest e Playwright de 18 passos, ligados ao CI.
- Flags novas (todas desligadas): `KOINON_WHATSAPP_CENTER_UI_ENABLED`, `KOINON_WHATSAPP_SIMULATION_ENABLED` (ignorada fora de dev/test), `KOINON_WHATSAPP_IDEMPOTENCY_SECRET` (+ `_PREVIOUS`).
- **CI `48451116263` em `64a19c4` (quatro jobs verdes):** `supabase/tests/whatsapp_communication_center.sql` passou; `test_whatsapp_channels_integration.py` + `test_whatsapp_center_integration.py` = 36 passaram, 0 skips (o passo falha com skip); Playwright `communication-center.spec.ts` = 1 passou (jornada de 18 passos, 409 de idempotência, destinatário sem consentimento, CSRF e negação ao gestor B); Playwright anterior (15) e Firebase (14) seguiram verdes. Local: pytest backend completo, ruff e mypy limpos; Vitest novo (BFF, cliente, domínio, shell) e typecheck/lint limpos.
- **Não provado:** nenhuma revisão visual manual (as capturas `whatsapp-center-*.png` só existem no artefato do CI e não foram inspecionadas); polling/cancelamento do diálogo de pareamento só é exercido pelo E2E feliz (sem jsdom para teste de componente); módulo desligado/indisponível coberto em pytest e Vitest, não em E2E.
- Próxima ação: revisão independente (Codex) e decisão de GO; Fase 03 não iniciada.

## 2026-12-09 · WhatsApp Foundation 01B (branch `launch/whatsapp-foundation-01b`)

- Base `60757fd`. Detalhes, tabela de problemas e plano da Fase 02: `docs/design/whatsapp-foundation-01b.md`.
- Corrigido: operações de canal agora respeitam o provedor ativo (e simulado x real) em todas as ações; canal `failed` não trava mais a criação de outro; conflito de criação vira erro de domínio (só SQLSTATE); mensagens presas em `processing` viram `delivery_unknown` por `reconcile_stuck` (sem reenvio); organização suspensa não lê canal; `disconnect` idempotente; `{error:true}` com HTTP 200, QR não pronto e recibos de mensagens recebidas tratados na Evolution; create com timeout de 30 s.
- Evolution 2.3.8 conferida no código-fonte (`integration` minúsculo é o campo lido; formatos de connect, estado, logout, sendText e webhook). Fixtures derivadas em `backend/tests/fixtures/evolution_2_3_8` (não capturadas). Continua **sem homologação real**; ver lista de não confirmados no doc.
- **CI `48443508076` (quatro jobs verdes):** `test_whatsapp_channels_integration.py` rodou contra PostgreSQL descartável como login de menor privilégio, 16 passaram, 0 skips (o passo falha se houver skip ou DSN ausente); inclui corridas (8 criações -> 1 canal; 8 envios com a mesma chave -> 1 mensagem; 8 eventos iguais -> 1 aplicado). Local: pytest backend 204 passaram e 23 skips de banco, ruff e mypy limpos.
- Riscos maiores não tratados: chave de idempotência reutilizada com outro conteúdo, instâncias órfãs na Evolution, mock em memória por processo, chave global da Evolution alcança todas as instâncias, `reconcile_stuck` sem agendador.
- Próxima ação: revisão independente (Codex) e decisão de GO para a Fase 02 (Central de Comunicação), que não foi iniciada. Sem merge, deploy ou migration remota.

## 2026-12-09 · WhatsApp Foundation 01 (branch `claude/salmo23-whatsapp-foundation-01`)

- Base `1e6497c` (`launch/salmo23-mvp`); `supabase/.temp/` preservada e fora dos commits. Documento completo: `docs/design/whatsapp-foundation-01.md`.
- Entregue: contrato de provedores (`backend/app/domain/whatsapp_provider.py`), provedor Mock (só dev/test), adaptador Evolution 2.3.8 com transporte injetável, `ChannelService` autorizado (`application/whatsapp_channels.py`), store Postgres, migration `20261214120000_whatsapp_provider_foundation.sql` (RLS, funções do gateway) e `supabase/tests/whatsapp_channels.sql` (ligado ao CI). Flags novas `KOINON_WHATSAPP_CONNECTIONS_*`, `KOINON_WHATSAPP_MOCK_ENABLED`, `KOINON_EVOLUTION_*`, todas desligadas.
- Integração Meta Cloud preservada sem alteração; adaptação ao contrato fica para depois.
- Testes que rodaram (venv 3.14 temporário): pytest backend completo, incluindo 69 novos (contrato, mock, Evolution com transporte simulado, isolamento entre duas organizações, idempotência, dedup, eventos fora de ordem); ruff e mypy limpos; `git diff --check` limpo.
- **CI (branch `launch/whatsapp-foundation-01`, run 48440128789):** `quality`, `isolated-sql`, `auth-stack-smoke` e `infrastructure` passaram; a migration aplicou e `supabase/tests/whatsapp_channels.sql` passou (isolamento entre tenants, grants, idempotência, dedup, ordem, organização suspensa). Antes disso, dois ajustes só no teste SQL (provedor livre no caso de unicidade; leitura de tabela como dono) e uma falha de infraestrutura do runner (registry 'Rate exceeded'), repetida.
- **Não rodou:** Vitest/Playwright (nenhuma mudança de frontend) e `PostgresChannelStore` por Python contra um banco (as funções SQL foram provadas só pelo teste SQL). Nada foi homologado com Evolution real.
- Pendências: respostas de `connect`/`connectionState`, corpos dos webhooks e o campo `integration` da Evolution não verificados no código-fonte; sem rota de webhook, tarefa Celery, ligação em `create_app` nem `RecipientPolicy` real (consentimento); `Exited (1)` do laboratório não investigado.
- Próxima ação: revisão independente pelo Codex; depois a Fase 02 (Central de Comunicação). Não iniciada.

## 2026-12-09 · Hotfix P0 · Permissões da imagem Docker comercial

- **Sintoma (VPS):** com a imagem `5384aad0cb1e` o backend caiu com `PermissionError: [Errno 13] ... '/app/app/infrastructure/auth.py'`; o rollback automático restaurou `aa14f3e` (seis serviços saudáveis). Diagnóstico na imagem: usuário `uid=100(koinon)`, `/app/app/infrastructure` `drwxrwxr-x root root`, `auth.py` `-rw------- root root`.
- **Causa:** o checkout feito na VPS sob `umask 077` gerou arquivos 600; `COPY` preserva o modo e a imagem ficou ilegível para o usuário `koinon`. A homologação anterior rodou com o UID do operador, o que mascarou o problema. Além disso `adduser --home /app` deixava `/app` pertencente a `koinon` (código substituível pelo usuário da aplicação).
- **Correção:** `backend/Dockerfile`: `--no-create-home` (o `/app` é criado pelo `WORKDIR`, do root); depois dos `COPY`, `chown -R root:root /app`, `chmod 755 /app`, `chmod -R u=rwX,go=rX` (diretórios 755, arquivos 644, executáveis 755, sem escrita de grupo/outros), verificação que falha o build se algum modo fugir disso, e, já como `USER koinon`, checagem de leitura de `wsgi.py`, `app/` e `rulebook/`. `USER koinon` mantido; sem chmod 777, sem root, segredos não tocados (ficam em `$CONFIG_DIR`, fora da imagem, e `.dockerignore` segue excluindo `.env*` e chaves). `Dockerfile` (frontend): o estágio `builder` normaliza `.next/standalone`, `.next/static` e `public` (`u=rwX,go=rX`) antes do `COPY --chown=node:node`; o frontend já funcionava porque o dono é `node`, mas agora o modo não depende do umask. `scripts/deploy/update.sh`: checkout (e rollback) por `checkout_revision`, subshell com `umask 022`, só no git; segredos continuam com `chmod 600` explícito.
- **Teste de regressão:** `scripts/deploy/tests/test-image-permissions.sh [backend|frontend|all]` monta o contexto com arquivos 600/diretórios 700 (efeito do umask 077), constrói as imagens, roda como usuário padrão (sem `--user`), valida UID != 0, leitura/travessia do código, dono root e não gravável, `import app`, `create_app`, `wsgi`, Gunicorn com `/health/live` e `/api/v1/status`, e a regra do `update.sh`. Ligado ao job `infrastructure` do CI.
- **Verificação:** esta máquina (Windows) não tem Docker/WSL, então a construção da imagem e o teste novo **não rodaram localmente**; a evidência é o CI: o commit `cb46246` passou nos quatro jobs (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`), incluindo o teste novo (build backend e frontend sob contexto 600/700, execução como usuário padrão, Gunicorn e health checks). O primeiro push (`10651b6`) falhou só por um flag inválido no script (`--no-deps` em `docker run`); o build do backend com o guard já tinha passado. **Correção posterior (`d69e49b`):** o `docker run` das assertions Python (heredoc) não tinha `-i`, então o stdin não chegava ao `python -I -` e o bloco saía com sucesso sem executar nada (o `cb46246` passou em vazio nessa parte). Com `-i` o CI mostra `imports ok as uid 100` e os quatro jobs passaram. Só o primeiro `docker run` usa heredoc; o do frontend usa `sh -c`. Não foi feita a prova negativa (rodar o teste contra o Dockerfile antigo). Localmente: `bash -n`, `test-docker-cli.sh` ok, `git diff --check` limpo. `test-whatsapp-deploy.sh` falha aqui só porque o NTFS não aplica `chmod 600` (preexistente, não relacionado).
- Não feito por instrução: merge, deploy, migrations, qualquer ação na VPS ou serviços remotos. Reimplantar a VPS exige o commit desta correção; para o checkout já restritivo na VPS o Dockerfile corrige sozinho (não precisa de `chmod` manual).

## 2026-12-09 · AUTH-01C.2 · Hotfix do validador Firebase (X.509)

- **Causa raiz (confirmada na homologação real, mesmo token):** o endpoint de certificados do Google devolve X.509; `FirebaseIdTokenValidator` passava o PEM do certificado ao PyJWT, que lançava `InvalidKeyError` (virava `AuthenticationError` e HTTP 401 antes da verificação do e-mail). Os testes antigos usavam chave pública RSA em PEM e não detectavam. Com a chave extraída do certificado o mesmo token passou.
- **Correção** (`backend/app/infrastructure/auth.py`): `_rsa_public_key` extrai a chave RSA (>= 2048 bits) do certificado (aceita também PEM de chave pública); o cache guarda chaves já extraídas, com a mesma janela de 1 h e recarga por `kid` desconhecido (rotação). Entrada ilegível é descartada; conjunto sem chave utilizável é recusado. RS256, issuer, audience, exp, iat, sub, auth_time e role inalterados; mensagens de erro não incluem token nem PEM.
- **TDD:** teste vermelho com certificado X.509 sintético (falhou com `InvalidKeyError`), depois verde. Novos testes: certificado válido (`validate` e `validate_for_provisioning`), claims inválidas com controle positivo, assinatura de outra chave, `kid` desconhecido, certificado malformado (sem vazar), rotação com chave aposentada. Evidência: `docs/evidence/auth-01c2/`.
- Local: pytest completo ok, ruff e mypy ok, Vitest 153/153 com `KOINON_TEST_PYTHON` (venv 3.12 temporário), typecheck ok. Sem mudança de migration, VPS, Firebase/Supabase remoto ou flag.
- Retomar a homologação real exige reimplantar a VPS com o commit desta correção.

## 2026-12-09 · Sprint comercial Salmo23 (branch `launch/salmo23-mvp`)

- Base: `178ff6f` contém `aa14f3e` (implantado na VPS). Branch criada a partir dele; sem merge na main, sem migration, sem VPS, sem Supabase/Firebase remoto, sem flag ligada.
- **Identidade:** Salmo23 é o nome visível; Koinon segue como nome técnico (pacotes, chaves, variáveis, testes técnicos). Ponto único: `src/lib/brand.ts` (nome, slogan, módulos) e `src/components/brand.tsx` + `public/brand-*.svg` (wordmark **provisório**, trocar quando chegarem os arquivos oficiais; nenhuma logomarca definitiva foi inventada). Módulos: "Cuidado Pastoral", "Salmo23 Conexão", "Salmo23 Fluxo". Metadados com template de título e Open Graph. Faltam ícone Apple, imagem OG e manifest (dependem dos arquivos oficiais).
- **Login/onboarding:** layout dividido (painel de marca + formulário), Google primeiro quando configurado, abas Entrar/Criar conta, recuperação de senha, texto de acesso pendente com três passos. Só UI: fluxos, flags e autorização intactos; o formulário do piloto mantém rótulos "E-mail", "Senha" e "Entrar com segurança". Os provedores Firebase não foram vistos na tela (flag desligada localmente); só tipos/lint.
- **Workspace:** tipografia sans moderna (pilha de sistema, sem fonte externa) em `.area-shell`/`.platform-shell`, títulos compactos, grupos da sidebar mais respiráveis, acento verde em Cuidado Pastoral (antes roxo), números sem serifa. Sidebar recolhível, ícones lucide e navegação mobile inferior já existiam.
- Testes ajustados só pelo nome renomeado: `tests/flow.spec.ts` ("Cuidado Pastoral"), `tests/product-evolution-shell.spec.ts` ("Administração Salmo23", "Bem-vindo ao Salmo23"). Nenhuma asserção removida.
- Local: typecheck, lint e build ok; Vitest 152/153 (a falha é `connect-ai.integration` sem `KOINON_TEST_PYTHON`, anterior a esta sprint); Playwright completo 35 passaram, 15 pulados (autenticados, sem Docker) e 4 falhas de instabilidade sob carga (`flow`, `flow` mobile, `journey-builder` teclado, `dashboard` estados) que passam 9/9 em repetição. As suítes regravam capturas antigas em `docs/evidence`; foram restauradas. Capturas desta sprint: `docs/evidence/commercial-launch/`.
- Não feito: polimento mais profundo de Pessoas e dos formulários de Comunicação/Conexão (só tipografia/cartões), modais centralizados, estados de carregamento além do esqueleto existente. CI do `a60afb7`: `auth-stack-smoke` falhou na suíte Firebase simulada (mobile, vínculo de conta): o ícone do Google alargou a linha de botões e ultrapassou a tela. Corrigido com quebra de linha (`workspace.css`); suíte Firebase 14/14 local. Regra: botões de provedor em `.dialog-actions` devem quebrar linha. **CI do `5b66a1b`: os quatro jobs passaram** (`quality`, `auth-stack-smoke`, `isolated-sql`, `infrastructure`). GO para homologação assistida na branch `launch/salmo23-mvp`, com as limitações acima.

## 2026-12-09 · Skill `playwright-cli`

- `@playwright/cli` 0.1.25 integrado ao processo: depois de cada implementação visual, inspeção no navegador (fluxos, capturas, responsividade, teclado, console, estados de carga e erro, persistência após recarregar). Protocolo, ambientes e proibições em `docs/ai/SKILLS-INDEX.md` (seção "Validação no navegador"); procedência em `docs/agent-skills/README.md`; resumo em `AGENTS.md` e em `koinon-quality-assurance`.
- A instalação tinha criado `.claude/skills/playwright-cli/` direto. Movida para a fonte canônica `.agents/skills/playwright-cli/` (sem `allowed-tools`, com os limites do Koinon no topo) e o adapter foi gerado por `node scripts/sync-claude-skills.mjs` (20 adapters, `--check` ok). Config do projeto: `.playwright/cli.config.json` (canal `msedge`); saídas em `.playwright-cli/`, já ignorada pelo git.
- Regras: local com dados sintéticos primeiro; VPS por `https://localhost:8443` só com autorização específica por sessão e somente leitura; nunca o perfil pessoal, `attach --extension/--cdp`, `state-save` ou `cookie-*` com sessões reais; sem credenciais em respostas; sem ações destrutivas. Complementa os testes Playwright e o CI, não os substitui; nenhum teste foi alterado.
- Verificado nesta etapa contra `/visual-test/cuidado` local: `open`, `find`, `resize`, `press`, `eval`, `console`, `screenshot`, `reload`, `route`/`unroute` e `set-reduced-motion` funcionam. Cuidado: `screenshot --filename=` sem pasta grava na raiz do repositório; usar `.playwright-cli/`.
- Nenhuma mudança na aplicação, nenhum acesso à VPS, nenhum push.

## 2026-12-09 · Cuidado pastoral unificado

- Problema: o painel contava só o legado (`definition_version_id is null`), então "Em acompanhamento" ficava em zero com jornada personalizada. Agora há um cabeçalho único, indicadores e abas **Acompanhamentos**, **Tarefas** e **Histórico**. Sem migration, sem RPC novo, sem disparo.
- Indicadores (`src/domain/care-overview.ts`): **Pessoas em acompanhamento** = pessoas únicas (personalizadas abertas ∪ legadas não integradas; quem está nas duas conta uma vez, com detalhe "X personalizadas · Y legado · Z nos dois"); **Novos visitantes** = pessoas dos últimos 30 dias; **Tarefas pendentes/atrasadas** = tarefas, por contagem exata no banco. Consulta indisponível mostra "—"; truncada (500 abertas) mostra "pelo menos N". A taxa de integração existe só na visão legada; concluir jornada personalizada nunca é integração.
- Acompanhamentos: jornadas personalizadas é a visão padrão; "Acompanhamento legado" é seletável (padrão quando só há legado). Equipe sem permissão de gerir pessoas vê só o legado.
- Tarefas: criar, concluir e cancelar, com vínculo opcional a jornada legada **ou** personalizada (a RPC `save_care_task` já aceitava). Limitação: a tarefa liga à jornada, não à etapa; a tela não edita tarefa já criada. Lista traz até 300 (aviso se truncar).
- Histórico: jornadas personalizadas encerradas (até 100) e tarefas concluídas/canceladas.
- Removidos (decisão de desenho, a confirmar): contagem "Visitas registradas", filtro de período, resumo de etapas e indicador "Contatos pendentes"; janela de visitantes fixa em 30 dias.
- Limites: pendentes até 300 e encerradas até 100 (listas separadas, para tarefa antiga não esconder pendente); pessoas e jornadas legadas usam contagem exata para marcar "pelo menos N" quando o PostgREST corta linhas. Quem não gerencia pessoas vê só o legado, sem mensagem de indisponibilidade.
- Evoluções futuras (não bloqueiam a homologação): reintroduzir, se o produto quiser, "Visitas registradas", filtro de período, resumo de etapas legado e "Contatos pendentes" (removidos nesta tela por decisão de desenho); e os menores adiados abaixo.
- Revisão independente feita; achados Importantes corrigidos com teste. Menores adiados: truncamento falso quando há exatamente 500 abertas; histórico de tarefas sem data nem aviso próprio; consultas de jornadas personalizadas ainda rodam para quem não gerencia (RLS filtra).
- Arquivos: `care-workspace.tsx`, `care-tasks.tsx`, `care-legacy-board.tsx`, `care-types.ts` (o antigo `care-panel.tsx` saiu), carga em `src/app/area/[module]/page.tsx`, fixture `src/app/visual-test/cuidado`, spec `tests/care-unified.spec.ts`. Desenho e plano: `docs/superpowers/specs|plans/2026-12-09-care-unification*.md`. Capturas: `docs/evidence/care-unification/`.
- CI do `10ef9d2` (run 48230095762): `quality`, `infrastructure` e `isolated-sql` ok; `auth-stack-smoke` falhou em "Jornadas: modelo, publicação, entrada…" por timeout em `selectOption`. Causa real, não do teste: numa organização só com legado e jornada recém-publicada, a tela abria no legado e escondia o formulário de inserir na jornada personalizada. Regra corrigida: abre em personalizadas quando há pessoa em jornada personalizada **ou** jornada publicada (ou nada em legado); abre no legado só quando há legado e nenhuma jornada publicada.
- Teste autenticado legado (`phase03b3-auth.spec.ts`, "o responsável é escolhido pelo nome"): só ganhou o passo explícito de clicar "Acompanhamento legado"; nenhuma asserção foi removida ou afrouxada. O quadro mantém o nome acessível iniciado em "Kanban de integração".
- CI do `15f375f` (run 48298498925): `quality`, `isolated-sql` e `infrastructure` ok; `auth-stack-smoke` 9 passaram e 1 falhou ("o responsável é escolhido pelo nome"): após `page.reload()` a tela voltava à visão padrão e o quadro legado sumia. Correção de produto: aba e visão ficam na URL (`?aba=`, `?visao=legado|personalizada`, via `history.replaceState`), então recarregar ou compartilhar o link mantém o lugar. O teste não foi alterado além do clique já registrado.
- CI do `9b9742f` (run 48300354765): mesmos três jobs ok e o mesmo teste falhou (9 passaram, 1 falhou; os testes autenticados novos, que vêm depois na ordem serial, não chegaram a rodar). Causa: `replaceState(window.history.state, …)` faz o Next tratar a chamada como interna e não atualizar a URL canônica; o refresh de uma Server Action reescrevia a URL antiga. O spec sintético não pegava porque recarregava antes do refresh terminar. Correção: `replaceState(null, …)` (padrão da documentação do Next); teste sintético reproduz o refresh e esperava falhar antes (URL voltava a `aba=tarefas`). Pinos novos: a URL mantém `org` e demais parâmetros; pedido `visao=personalizada` por quem não gerencia não abre jornadas personalizadas.
- **CI do `b760d3a` (run 48302888773): os quatro jobs passaram** (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`). `phase03b3-auth.spec.ts`: 15 passaram, 0 pulados, 0 falhas, incluindo os três testes autenticados novos (indicadores sem duplicidade, tarefa vinculada a jornada personalizada com conferência via REST, permissões e isolamento Alfa/Beta pela tela e pela API); suíte Firebase simulada: 14 passaram. Nenhum teste existente foi enfraquecido.
- Novos testes autenticados no mesmo arquivo (rodam só no CI; sem Docker local): indicadores sem duplicidade (total = personalizadas + legado − nos dois, com pessoa nos dois), visões e abas; tarefa vinculada a jornada personalizada (conferida via REST), concluída e cancelada; permissões do colaborador; isolamento Alfa/Beta pela tela e por REST/RPC (leitura entre organizações vazia, tarefa com jornada de outra pessoa recusada). Não cobertos de forma autenticada: organização sem nenhuma jornada (coberto no spec sintético).
- Lição: rótulos `.sr-only` (absolute) dentro de contêiner com rolagem vazavam largura para a página; o quadro legado agora é `position: relative`.

## 2026-12-09 · Quadro de jornadas no Cuidado

- Jornadas personalizadas em lista e quadro por versão publicada; colunas são as etapas da versão, com contagem e filtros de responsável, situação e prazo. Transição só por `complete_care_journey_step`; recusa atualiza a tela. Quadro legado inalterado. Sem migration e sem RPC novo.
- A nota "mensagem permitida" das etapas virou anotação, sem sentido de autorização. O editor de jornadas ainda usa "Permitir mensagens", com explicação ao lado.
- Limites: consulta traz até 500 abertas e 100 encerradas (a tela avisa); versão atual de jornada arquivada aparece como "(anterior)".
- Plano e reatribuição (separada): `docs/superpowers/plans/2026-12-09-care-journey-board.md`. Capturas: `docs/evidence/care-journey-board/`.
- Fase 0, auditoria e nome (Salmo23 comercial, Koinon técnico) seguem como antes.

## 2026-12-09 · Skill `frontend-design`

Registrada em `docs/ai/SKILLS-INDEX.md` (finalidade, limites e ordem com Superpowers e Impeccable). Só documentação. Escopo de produto inalterado.

## Agente anterior

Claude Code (Sonnet 5.5), WhatsApp Foundation 01B.

## Commit de referência

Branch `launch/whatsapp-foundation-01b` (base `60757fd`), publicada só para o CI. Sem merge.

## Testes (2026-12-09, Cuidado unificado)

- Local: Vitest completo 152/152 com `KOINON_TEST_PYTHON` (venv 3.12 temporário com `backend/requirements.txt`); antes, sem a variável, `connect-ai.integration` falhava por falta do Flask sintético; typecheck, lint e build ok; Playwright `care-unified` 15/15. Instável, registrado à parte: `flow.spec.ts` "visitante, cuidado, presença, conversão e restauração" (demo) falhou uma vez na suíte completa e passou em 12/12 execuções repetidas; já havia oscilado antes e não toca o Cuidado real. CI e fluxo autenticado com Docker não rodaram.

## Testes anteriores (2026-12-09)

- CI: https://github.com/FelipeAlves4/koinon/actions/runs/48221146180 · quatro jobs com sucesso; fluxo autenticado sintético 12/12 e Firebase simulado 14/14.
- Local: Vitest 119/119; Pytest 114 passaram e 7 pulados; ruff, mypy, typecheck, lint e build ok.
- Playwright local: 20 passaram, 12 autenticados pulados (sem Docker) e 1 falha em `flow.spec.ts` (demo, "visitante, cuidado, presença…") que passou na repetição. Já tinha oscilado antes; vale estabilizar.
- Larguras 320, 375, 768, 1280 e 1920 px sem rolagem de página. Teclado coberto na troca de visão e nas ações; sem leitor de tela nem aparelho real.
- `KOINON_TEST_PYTHON`: venv temporário 3.12 com `backend/requirements.txt`. As suítes Playwright regravam capturas em `docs/`; restaurar o que não for da tarefa.

## Hospedado (informado pelo usuário)

VPS em `ca77c65`. O Supabase remoto tem as 25 migrations, incluindo `20261213120000_care_journey_step_options.sql` (aplicada; informado pelo usuário, não verificado por agentes). O Cuidado unificado não exige migration nova.

## Pendências

- Operador: `IMPECCABLE_BIN` em `.claude/settings.local.json` (os hooks de sessão ainda executam o binário).
- Reatribuição em jornada personalizada: revisar autorização antes de implementar.
- Número de teste da Meta, revisão LGPD. AUTH-01C.2 corrigido (ver acima); falta repetir a homologação real na VPS.

## Próxima ação

**GO para homologação na VPS (decisão do operador)** com o código validado em `b760d3a` (os commits seguintes são só documentação). Não há migration a aplicar: o remoto já tem as 25. Publicar a aplicação com as flags como estão e conferir na tela: "Pessoas em acompanhamento" soma pessoas únicas, abas e visões, tarefa vinculada a jornada personalizada, e `?aba=`/`?visao=` preservando `org`. Reversão: voltar a aplicação para `ca77c65`; nada a desfazer no banco.

## Bloqueios

Número de teste, credenciais da Meta e homologação Firebase dependem do operador.
