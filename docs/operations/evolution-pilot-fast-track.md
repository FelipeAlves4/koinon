# Piloto Evolution · Fast Track isolado (branch `feature/whatsapp-evolution-pilot`, base RC1 `9dc056a`)

Status: **diagnóstico e infraestrutura preparados; a prova real (QR + envio) NÃO foi executada.** Impedimentos concretos na seção 4.
Nada tocou main, commercial-rc1/rc2, VPS, Supabase remoto ou deploy. Worktree separado; sem migration.

## 1. Já implementado (não reconstruir)
| Item do roteiro | Onde | Prova |
|---|---|---|
| Adaptador Evolution 2.3.8 (7 operações: create, webhook/set, connect, connectionState, logout, sendText, fetchInstances) | `backend/app/infrastructure/whatsapp_providers/evolution.py` | 87 testes passam (contrato, canal, webhook) com fixtures derivadas do código-fonte 2.3.8 |
| Criação de instância, QR (`POST …/channels/{id}/pairing`), estado, desconectar | `ChannelService` + `presentation/whatsapp_channels.py` | idem; UI `PairingDialog` em `src/components/communication-center/connections.tsx` |
| Envio pela Central (idempotência, consentimento, fingerprint HMAC, linha do tempo) | Central `/area/comunicacao/central` | CI da WA 02 (jornada de 18 passos, **com Mock**) |
| Webhook (`POST …/evolution/webhook`): segredo em header (tempo constante), tenant resolvido pelo canal, resposta uniforme | `presentation/whatsapp_channels.py` | `test_whatsapp_evolution_webhook.py`; isolamento entre 2 organizações no SQL e na integração |
| Meta oficial preservada | rotas `cloud*` e `CloudWhatsAppProvider` | nenhuma linha alterada |
| Disparo em massa | não existe rota de lote; envio é unitário por destinatário elegível | nada habilitado |
| Perfil WA-LAB (portão Caddy com só 7 operações, redes internas) | `deploy/homologation/compose.wa-lab.yaml`, `wa-lab.sh` | política com 70 mutações; prova no CI |

Tudo ligado por flags desligadas por padrão (`KOINON_EVOLUTION_ENABLED`, `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=evolution`, `KOINON_EVOLUTION_WEBHOOK_SECRET` ≥ 32 caracteres, `KOINON_EVOLUTION_ORIGIN` exata, nunca `*`).

## 2. Versão, licença, dependências (fontes públicas; conferir de novo antes de usar)
- 2.3.8 é a última estável com o adaptador conferido. A **2.4.0 (06/05/2026) exige ativação de licença** no servidor da Evolution Foundation; sem ela os endpoints respondem 503. **Não usar** sem decisão jurídica/comercial. Licença do código: Apache 2.0 com condições próprias (texto atual não confirmado por mim).
- Imagem: `evoapicloud/evolution-api:v2.3.8` (digest a fixar). Dependências: PostgreSQL e Redis (sobem no compose do piloto).
- **Risco conhecido do pareamento:** ver `docs/operations/wa01-first-real-demo.md` §1. O laboratório anterior gerou QR e ficou em `connecting` ("not logged in, attempting registration"); issue upstream #2437 segue aberta, sem correção de mantenedor. Este piloto **pode falhar pelo mesmo motivo**, fora do nosso código.
- Integração não oficial (Baileys): risco de bloqueio do número. Só número de teste exclusivo; nunca de clientes.

## 3. Infraestrutura isolada (nova, nada executado)
`deploy/evolution-pilot/compose.yaml` + `evolution-pilot.env.example` (segredo ignorado pelo Git). Projeto próprio `koinon-evo-pilot`; porta só em `127.0.0.1:18081`; Postgres e Redis em rede `internal`; webhook global desligado; persistência de mensagens/contatos desligada; limites: Evolution 1 CPU/768 MB, Postgres 0,5 CPU/256 MB, Redis 0,25 CPU/96 MB. **Consumo estimado (teto configurado): ~1,75 CPU e ~1,1 GB RAM; típico em repouso esperado ~400–600 MB (estimativa, não medida)**; disco: imagem ~0,5–1 GB mais volumes pequenos. YAML validado por parser; **`docker compose config` não rodou (Docker ausente nesta máquina).**

## 4. Impedimentos concretos (por que a prova real não foi feita nesta janela)
1. **Docker/Compose não está instalado nesta máquina** (`docker` não existe). Sem ele não há Evolution para criar instância nem gerar QR.
2. **O QR exige um celular com número de teste exclusivo**: ação do usuário; não é automatizável nem deve ser.
3. **Risco upstream do pareamento** (acima): pode falhar mesmo com tudo certo. Máximo 2–3 tentativas espaçadas.
4. Pendentes já conhecidos e não implementados por decisão anterior: termo de ciência de riscos versionado; seletor de provedor por igreja (a comercial só aceita `cloud`; Evolution exige a flag global do backend, uma Evolution por vez).

## 5. Roteiro de execução isolada (local, 1 hora)
1. Instalar Docker Desktop. `docker compose version` ≥ 2.17.
2. `cd deploy/evolution-pilot`; copiar o `.env.example`, preencher com valores aleatórios (chave 16+ caracteres); `docker pull` e fixar o digest em `EVO_PILOT_IMAGE`.
3. `docker compose -p koinon-evo-pilot --env-file evolution-pilot.env up -d`; `curl http://127.0.0.1:18081/` deve responder (sem expor a chave).
4. Backend local (venv do `backend/`) com: `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true`, `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=evolution`, `KOINON_EVOLUTION_ENABLED=true`, `KOINON_EVOLUTION_BASE_URL=http://127.0.0.1:18081`, `KOINON_EVOLUTION_ORIGIN=http://127.0.0.1:18081`, `KOINON_EVOLUTION_API_KEY` e `KOINON_EVOLUTION_WEBHOOK_SECRET` (os mesmos do env do piloto; o segredo do webhook é novo, 32+). Para o webhook alcançar o Flask a partir do contêiner, `KOINON_EVOLUTION_WEBHOOK_URL=http://host.docker.internal:<porta do Flask>/api/v1/communication/whatsapp/evolution/webhook` (a Evolution pode recusar nomes sem ponto; ver caveat no WA-LAB). **Rotas só em ambiente local, banco local descartável.**
5. Na Central: criar canal → "Parear" → escanear o QR com o número de teste → estado "Conectado".
6. Enviar uma mensagem a um destinatário de teste **com consentimento**; conferir `delivery`/`read` pelo webhook na linha do tempo.
7. Segundo canal de outra organização: confirmar que eventos e mensagens não cruzam (testes automáticos já cobrem; repetir manualmente).
8. Encerrar: `docker compose -p koinon-evo-pilot down -v` (só este projeto) e desconectar o aparelho no WhatsApp.
Rollback: apagar o projeto do piloto; nada mais foi alterado.

## 6. Implantação isolada na VPS (só com autorização expressa; não executar sem ela)
Usar o perfil WA-LAB já provado no CI (`wa-lab.sh check|on|probe|off`, `docs/operations/wa01-evolution-lab.md`), apontando `HML_WA_LAB_CONTAINER` ao contêiner do piloto (conectado à rede `wa-lab` em tempo de execução). A Evolution nunca na mesma rede da api; o portão só deixa passar 7 operações e 1 webhook. Produção continua Mock/Meta; Evolution jamais em produção sem termo de riscos.
