# SALMO23 · ME 03 — Avisos e central de notificações

**Branch:** `feature/member-experience-01`, sobre a ME 02 (`4e550b0`; CI `48712750299`). **Estado:** implementação validada em CI, entregue para avaliação visual local. Sem merge, deploy, migration remota, push/e-mail/WhatsApp ou mudanças na PX 06.

## Arquitetura

Gestores entram em `/area/avisos`, que usa o contexto pastoral existente e exige papel `gestor`. A edição cria ou altera um rascunho/publicação por RPC; a prévia mostra texto e audiência antes da publicação. Publicar e arquivar são RPCs separadas, transacionais e auditadas. O editor não envia dados de People, jornadas ou aconselhamento. O conteúdo é texto simples renderizado por React, com quebras preservadas; HTML não é interpretado.

`20261219120000_member_experience_03.sql` adiciona avisos, relação de audiência com FK composta para congregações, auditoria administrativa, leituras de aviso, eventos de notificação, leituras individuais e marcador de leitura geral. A função de elegibilidade resolve a identidade canônica, vínculo ativo da ME 01, igreja ativa, pessoa não arquivada e congregação atual; RLS e RPCs mantêm rascunhos e outros tenants fora da Área do Membro. O administrador global não herda leitura ou publicação. Arquivar ou encerrar a visibilidade remove o aviso da lista e do detalhe; a central mostra uma linha neutra, sem título nem link para o conteúdo indisponível.

## Notificações: custo e limite

Cada transição de rascunho para publicado insere **um** evento por aviso, protegido por `unique(announcement_id)` e bloqueio da linha durante a publicação. Repetição e chamadas concorrentes não criam notificações duplicadas. A publicação custa O(1) em relação ao número de membros. Não há fan-out, fila ou envio externo nesta fase.

A central consulta eventos dos últimos **90 dias** por `(organization_id,created_at,id)` e usa cursor de dois campos, página de até 20 itens. O início programado só pode ficar até 30 dias à frente ao publicar, para que a notificação tenha pelo menos 60 dias dentro da janela; antes desse início, evento e contador não aparecem. A audiência é conferida na leitura, inclusive após troca de congregação ou revogação. Leituras individuais geram uma linha por item aberto; “marcar todas” atualiza um único watermark por identidade e igreja. O contador requer varredura dos eventos da igreja nos 90 dias com verificação de elegibilidade: custo proporcional ao volume de publicações no período, não ao total de membros. Se o volume de avisos crescer muito, medir a consulta antes de alterar retenção ou materializar contagens. A central não é arquivo permanente de comunicados; avisos ainda visíveis permanecem na lista própria.

## Experiência

- A navegação da comunidade apresenta Início, Avisos e Perfil, três alvos a 320 px. O sino abre a central e mostra o número de não lidas na igreja ativa.
- A Home exibe até três avisos reais ou um vazio honesto. Avisos mostra destaques primeiro e depois ordem de publicação; cada linha distingue conteúdo novo em texto.
- O detalhe registra leitura após abrir no navegador. A central agrupa itens por dia local de São Paulo, permite marcar um ou todos como lidos e não oferece link para destino indisponível.
- O painel pastoral oferece título, corpo, audiência, período UTC, destaque, prévia, edição e arquivo com confirmação. O horário é identificado explicitamente como UTC; fuso por igreja pertence a decisão futura.
- Estados de vazio, erro, carregamento, sucesso e acesso negado têm texto claro. O Shell mantém safe areas, foco visível e reduced motion da ME 02. Cores de ação usam o tom que passou contraste AA na ME 02.

## Segurança e integração

Toda escrita verifica sessão no Server Action e autorização novamente na RPC com `has_active_membership` ou `has_member_access`. IDs e organização vindos da URL/formulário são filtros, não autorização. `community_announcement_audience` impede congregação de outro tenant por FK composta. Nenhuma chave privilegiada vai ao browser. A área de Comunicação/Automações permanece separada: avisos internos não acionam seus canais nem exigem consentimento de WhatsApp. O timestamp novo `20261219120000` não colide com as migrations das branches `launch/px-06-stabilization` e `homologation/px-06-ci` consultadas. **Há uma colisão preexistente** entre `20261217120000_member_experience_01.sql` desta branch e `20261217120000_px06_platform_membership_by_email.sql` da PX 06; ela exigirá renumeração planejada antes de qualquer merge. Também revisar `ci.yml`, Shell e CSS. Nenhum arquivo da PX 06 foi alterado.

## Evidência e aceite

| Critério | Evidência / estado |
| --- | --- |
| SQL: rascunho, edição, publicação idempotente, audiência, tenant, leitura, arquivo, revogação, concorrência | `supabase/tests/member_experience_03.sql` (rollback) e `member_experience_03_concurrency.sh` passaram no CI. |
| Playwright autenticado: fluxo de gestor e membro, Home/Avisos/detalhe/central, capturas | `tests/member-experience-03-auth.spec.ts`: 2/2 passaram no banco descartável; regressões ME 01 (2/2) e ME 02 (1/1) passaram. |
| Vitest, typecheck, lint, build, regressões ME 01/02, quatro jobs | [Run `48764761962`](https://github.com/FelipeAlves4/koinon/actions/runs/48764761962): `quality`, `isolated-sql`, `auth-stack-smoke` e `infrastructure` verdes. |
| Visual 320/390/768/1280/1600, teclado, contraste, alvos e safe areas | 28 capturas autenticadas sintéticas em `docs/evidence/member-experience-03/authenticated/`; manager 320, avisos 390 e notificações 390 inspecionados. Dispositivo físico e leitor de tela seguem para validação humana. |

**GO técnico para avaliação visual do produto atual.** O usuário pediu checkpoint antes de redesign e ME 04; nenhuma dessas frentes foi iniciada. **NO-GO para publicação** permanece até os bloqueios de titularidade, menores, limites do Auth, colisões de migrations com a branch comercial e validação em aparelho real.

## Avaliação visual local

`npm run dev -- --hostname 0.0.0.0` serve a rota de desenvolvimento `/visual-test/member-experience-03`. Use `?view=manager` para o editor pastoral e `?view=home`, `announcements`, `detail`, `notifications` ou `profile` para as telas do membro. A rota é desativada fora de `next dev`, contém apenas nomes e e-mails `.invalid` e não grava ações; os links de prévia trocam as vistas. O fluxo autenticado real foi provado no CI, mas requer Supabase/PostgreSQL para execução interativa. Nesta máquina Docker/PostgreSQL não estão instalados. Na mesma rede, abrir `http://192.168.18.22:3000/visual-test/member-experience-03?view=manager` no celular enquanto o servidor local estiver ativo. IP pode mudar; conferir com `Get-NetIPAddress -AddressFamily IPv4`. As 28 capturas existentes são a referência do comportamento autenticado em tamanhos desktop e mobile. Não confundir a prévia com teste funcional de convite, login, persistência ou RLS.
