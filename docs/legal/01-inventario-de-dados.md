# LEGAL 01 · Inventário de dados (auditoria direcionada)

Data: 2026-12-11 · Base: código e migrations do repositório (branch `launch/px-06-stabilization`). **Não** inclui o estado real da VPS, do Supabase remoto ou de contratos com fornecedores: o que depende deles está em "A confirmar". Documento de apoio para revisão jurídica; **não** é parecer.

Convenções: **Controlador** = quem decide finalidade e meios. Para dados de pessoas cadastradas por uma igreja, a igreja é controladora e o Salmo23 é operador. Para a conta de quem usa a plataforma e para a contratação, o Salmo23 é controlador. **Base legal** é só uma hipótese a validar. **Sensível** = art. 5º, II e art. 11 da LGPD.

## 1. Tratamentos

| # | Tratamento | Dados (origem no código) | Sensível | Finalidade | Base a validar | Papel do Salmo23 | Fornecedores | Retenção hoje |
|---|---|---|---|---|---|---|---|---|
| 1 | Autenticação (senha) | E-mail, identificador, hash da senha, sessão (`auth.users`, cookie `sb-*-auth-token`) | Não | Acesso seguro | Execução de contrato; segurança | Controlador | Supabase Auth | Sem rotina; vive enquanto a conta existir |
| 2 | Login com Google/Firebase | E-mail, subject do provedor, vínculo (`koinon_private.identities`, `identity_links`), cookie `koinon-fb` | Não | Acesso por conta Google | Execução de contrato; consentimento do provedor | Controlador | Google/Firebase (**desligado por flag**) | Sem rotina |
| 3 | Vínculos e papéis | Usuário↔organização, papel (`organization_memberships`, `platform_administrators`) | Indireto (indica vínculo com igreja) | Autorização | Execução de contrato | Controlador | Supabase | Sem rotina |
| 4 | Membros e visitantes | Nome, telefone, e-mail, status membro/visitante/arquivado, congregação, grupo familiar (`people`, `family_groups`, `people_audit_log`) | **Sim**: a condição de membro/visitante de igreja revela convicção religiosa | Gestão da comunidade | **Definir pela igreja**; art. 11 | Operador | Supabase | Arquivamento lógico (`archived_at`); sem eliminação automática |
| 4a | Importação de pessoas por planilha (gestor) | Nome, telefone, e-mail, situação, congregação, data de nascimento, autorização de WhatsApp declarada (`people`, `communication_preferences`, `people_imports`). Arquivo lido no navegador, não armazenado; telefones e e-mails enviados antes para conferir repetidos | **Sim** (idem 4) | Gestão da comunidade; registrar a autorização informada pela igreja | A definir pela igreja; **validade da autorização declarada a validar**; art. 11 | Operador | Supabase | Sem rotina de eliminação |
| 5 | Cadastro público por QR/link | Nome, WhatsApp, telefone, e-mail, "como conheceu", pedido de contato (`signup_links`, `signup_submissions`) | **Sim** (idem 4) | Cadastrar visitantes | Consentimento do titular / art. 11 | Operador | Supabase | **Sem rotina de retenção** (limitação já registrada em `launch-sprint-03-whatsapp.md`) |
| 6 | Vínculos religiosos / cuidado pastoral | Jornadas, etapas, responsável, tarefas, histórico (`journeys`, `care_*`, `visits`) | **Sim** | Acompanhamento pastoral | A definir pela igreja; art. 11 | Operador | Supabase | Histórico preservado por desenho; sem eliminação automática |
| 7 | Comunicação e WhatsApp | Preferência de contato por finalidade, mensagens, estado de entrega, respostas recebidas, credenciais do canal cifradas (`communication_*`, `koinon_whatsapp.*`, `whatsapp_*`) | Possível (conteúdo livre) | Contato autorizado | Consentimento por finalidade | Operador | Meta (WhatsApp Cloud API, quando habilitada); Evolution **não habilitada** | Sem rotina para eventos de webhook (idem item 5) |
| 8 | Automações | Regras, gatilhos, fila de envio, histórico (`communication_automations`, `communication_outbox`, `flow_*`) | Herda dos dados usados | Mensagens por gatilho | Idem 7 | Operador | Supabase | Remoção preserva auditoria (arquivada/excluída) |
| 9 | Inteligência artificial | Telemetria de uso (`ai_usage_events`), conversas/memória do Connect (`connect_*`) | Possível | Sugestões com revisão humana | A definir | Operador | Google Gemini (**desligado por flag**; sem envio real) | Sem rotina |
| 10 | Logs e auditoria | Ações, atores, datas (`*_audit_log`, `identity_audit_events`, `platform_audit_log`) | Possível | Segurança e prova | Legítimo interesse (não sensível); exercício de direitos | Controlador/operador | Supabase | Sem rotina |
| 11 | Cookies e armazenamento local | Ver `/cookies` (4 itens + `s23_consent`) | Não | Sessão e preferências | Estritamente necessário; consentimento (preferências) | Controlador | — | Cookie de consentimento: 6 meses (proposta) |
| 12 | Aceites legais (novo) | Usuário, documento, versão, hash, hora do servidor, contexto, tipo (`legal_acceptances`) | Não | Prova de aceite/ciência | Execução de contrato; exercício regular de direitos | Controlador | Supabase | **A definir.** `user_id` vira nulo se a conta for eliminada; a prova (versão, hash, hora) permanece |
| 13 | Pedidos de titulares (novo) | Solicitante, escopo, tipo, status, detalhes livres ≤ 1000 caracteres (`data_subject_requests`, eventos) | Possível (campo livre) | Atender direitos | Obrigação legal | Controlador | Supabase | **A definir** |
| 14 | Backups | Cópias do banco (script `deploy/…/restore.sh`, `restore-check.sh` na homologação) | Herda tudo | Continuidade | Segurança | Controlador/operador | VPS | **A confirmar** (frequência, local, cifragem, retenção em produção). Backup contém dados já eliminados até expirar |
| 15 | Transferências internacionais | Dados em Supabase, Google/Firebase, Meta, Gemini | Herda | Operação | Art. 33 | — | Ver item 2 de `02-pendencias-aprovacao-juridica.md` | — |

## 2. Fornecedores e subprocessadores

| Fornecedor | Função | Estado no código | Localização do tratamento | Contrato/DPA |
|---|---|---|---|---|
| Supabase | Banco, autenticação, RLS | Ativo | **A confirmar** (região do projeto) | **A confirmar** |
| Hospedagem (VPS / Vercel) | Executar app e Flask | Ativo | **A confirmar** | **A confirmar** |
| Meta (WhatsApp Cloud API) | Mensagens oficiais | Código pronto; envio real só com flags e habilitação | Meta (exterior) | Termos da Meta; **a revisar** |
| Google / Firebase | Login com Google | **Desligado** | Exterior | **A revisar antes de ligar** |
| Google Gemini | IA | **Desligado**; flag `KOINON_GEMINI_REAL_ENABLED=false` | Exterior | **A revisar**; confirmar se dados entram em treinamento |
| Evolution API | WhatsApp não oficial (auto-hospedado) | **Não habilitar comercialmente** | Infra própria | Termo de riscos: minuta em `docs/legal/05-minuta-termo-evolution-api.md` |
| Redis / RabbitMQ / Celery | Filas internas | Ativo (infraestrutura própria) | Infra própria | — |

Nenhum novo fornecedor foi integrado por LEGAL 01. Não há analytics, pixel, publicidade nem script de terceiros no front-end (busca por `gtag`, `analytics`, `<script` em `src/`: sem ocorrências).

## 3. Responsáveis (papéis)

| Tema | Responsável | Observação |
|---|---|---|
| Decisão sobre dados de membros e visitantes | Igreja (controladora) | Salmo23 é operador; o contrato e o DPA precisam dizer isso |
| Conta, segurança, aceites, auditoria, contratação | Salmo23 (controlador) | **Encarregado: a nomear** |
| Atendimento ao titular | Salmo23 para a conta; igreja para os registros dela | Fluxo em `docs/legal/06-procedimento-direitos-do-titular.md` |
| Conteúdo jurídico dos documentos | Jurídico da empresa | Tudo em estado de minuta |

## 4. Lacunas encontradas (não resolvidas por LEGAL 01)

1. Não há rotina de retenção/eliminação para submissões públicas, eventos de webhook, mensagens e telemetria.
2. Não há exportação de dados do titular (portabilidade) nem anonimização automatizada de uma pessoa; o atendimento é manual e documentado.
3. O Flask e o Supabase (políticas por linha) autorizam por organização; **não** existe, no banco, uma barreira que impeça um usuário sem aceite de chamar diretamente a API do Supabase. A exigência de aceite está nas páginas e portas de entrada do Next (ver `docs/design/legal-01.md`).
4. Backups: política não verificada.
5. O texto de consentimento do WhatsApp (`whatsapp-acolhimento-v1`) e a base legal seguem pendentes de revisão jurídica (já registrado antes).
6. Na importação por planilha, a autorização de WhatsApp vem da declaração do gestor (marcada por padrão), sem pedido do sistema ao titular; o sistema não guarda prova colhida pela igreja.
