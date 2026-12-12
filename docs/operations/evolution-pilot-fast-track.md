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


---
# Parte 2 · Validação isolada na VPS (`/opt/koinon-evolution-pilot`)

Nada abaixo foi executado por mim: não tenho acesso à VPS (regra do projeto). Os comandos são para você rodar.

## 7. Auditoria: reaproveitar o WA-LAB para uma segunda instância do Salmo23?
**Não, sem alterar a homologação.** `deploy/homologation/lib.sh` fixa `HML_PROJECT="koinon-hml"` e o `compose.yaml` fixa `name: koinon-hml` (56 ocorrências de `koinon-hml` nos scripts e na política). Apontar `HML_ROOT=/opt/koinon-evolution-pilot` criaria um **segundo checkout operando o MESMO projeto Compose** e os mesmos volumes/redes da homologação viva: `up.sh`/`wa-lab.sh off` poderiam recriar a api e o banco dela. Foi descartado. Parametrizar o nome do projeto é possível, mas mexe nos scripts e na política da homologação e **não pode ser provado sem Docker**: fica como decisão sua (seção 9).

Consequência: este piloto prova a **Evolution real + o adaptador real do Salmo23** (`EvolutionProvider`: criar instância, QR, estado, envio individual, logout) com a sonda `backend/tools/evolution_pilot_probe.py`, sem tocar em nenhum serviço existente. A **interface da Central, o webhook recebido pelo Flask e o isolamento entre organizações** continuam provados pelo CI (Mock/stub) e só ficam provados com Evolution real na etapa 9. Não declaro o contrário.

## 8. Comandos (VPS, usuário `koinon` ou outro não-root com acesso ao Docker)
### 8.1 Publicar/transferir o código (do Windows)
Branch publicada em `origin/feature/whatsapp-evolution-pilot`. Bundle incremental (RC1 → piloto): ver SHA-256 na entrega. Na VPS:
```bash
sudo install -d -m 755 -o "$USER" /opt/koinon-evolution-pilot/{app,config,state}
scp feature-whatsapp-evolution-pilot.bundle <usuario>@<vps>:/tmp/evo-pilot.bundle        # do Windows
cd /opt/koinon-evolution-pilot
sha256sum /tmp/evo-pilot.bundle                                                          # confira com o valor da entrega
git clone -q https://github.com/FelipeAlves4/koinon.git app 2>/dev/null || true          # ou, sem GitHub:
git -C app fetch /tmp/evo-pilot.bundle feature/whatsapp-evolution-pilot:feature/whatsapp-evolution-pilot
git -C app checkout feature/whatsapp-evolution-pilot && git -C app rev-parse HEAD        # = SHA completo da entrega
```
(Se o diretório `app` ainda não for um clone: `git init app && git -C app fetch /tmp/evo-pilot.bundle <ref>`; o bundle exige que a RC1 `9dc056a` exista no repositório; com clone do GitHub isso já vale.)
### 8.2 Preflight (somente leitura) e segredos
```bash
cd /opt/koinon-evolution-pilot/app/deploy/evolution-pilot
./pilot.sh preflight        # memória/CPU/disco/porta + snapshot dos outros projetos
./pilot.sh init             # config/pilot.env modo 600; valores NÃO são impressos
./pilot.sh pin              # baixa a imagem, mostra digest e grava no pilot.env
```
Registre o digest impresso e **leia a licença** do `v2.3.8` (link impresso). Recuse se a imagem for 2.4.x.
### 8.3 Subir e verificar isolamento
```bash
./pilot.sh up               # sobe SÓ koinon-evo-pilot; chama verify
./pilot.sh status           # recursos reais (preencha a estimativa da seção 3 com estes números)
```
`verify` precisa terminar com todos OK: sem 0.0.0.0, admin em 127.0.0.1:18081, rede interna, outros projetos idênticos ao snapshot, `/instance/fetchInstances` sem chave = 401.
### 8.4 Acesso privado (túnel SSH, do Windows; porta só no loopback da VPS)
```powershell
ssh -N -L 18081:127.0.0.1:18081 <usuario>@<vps>
```
Depois, no Windows, `http://127.0.0.1:18081/` (a API exige a chave; ela fica em `config/pilot.env`, não copie para chat).
### 8.5 Sonda real (adaptador do Salmo23 contra a Evolution)
```bash
sudo apt-get install -y python3.12-venv   # Ubuntu: sem este pacote o `python3 -m venv` falha
cd /opt/koinon-evolution-pilot/app/backend && python3 -m venv /opt/koinon-evolution-pilot/venv && . /opt/koinon-evolution-pilot/venv/bin/activate
pip install -q -r requirements.txt && sudo apt-get install -y qrencode
grep ^EVO_PILOT_API_KEY= ../../config/pilot.env | cut -d= -f2- > /opt/koinon-evolution-pilot/state/key && chmod 600 /opt/koinon-evolution-pilot/state/key
P="python tools/evolution_pilot_probe.py --base-url http://127.0.0.1:18081 --key-file /opt/koinon-evolution-pilot/state/key --instance pilot-a"
$P health
$P qr          # escaneie no WhatsApp do número de TESTE exclusivo (Aparelhos conectados). No máximo 2-3 tentativas, espaçadas por horas.
$P state       # esperado: connected (open)
$P send        # destinatário de teste, sem eco; digite ENVIAR; UMA mensagem
```
**Se ficar em `connecting`:** registre `docker logs koinon-evo-pilot-evolution-1 2>&1 | sed -E 's/[0-9]{8,}/<n>/g' | grep -ciE 'companion_reg_refresh|pair-success|stream errored|device_removed|401|515'` (só contagens), o que apareceu no celular, a data e **pare**; `$P logout`, `./pilot.sh down`. Não insista.
### 8.6 Encerramento
```bash
$P logout; shred -u /tmp/evo-qr-* 2>/dev/null; shred -u /opt/koinon-evolution-pilot/state/key
cd /opt/koinon-evolution-pilot/app/deploy/evolution-pilot
./pilot.sh down --purge     # remove SÓ contêineres, redes e volumes koinon-evo-pilot; depois verifique:
./pilot.sh verify || true   # (sem pilot, apenas confirma que os outros projetos seguem idênticos ao snapshot)
```
No celular: Aparelhos conectados → desconectar. O diretório `/opt/koinon-evolution-pilot` pode ser removido por você quando quiser (não removo nada).

## 9. Decisão pendente para provar a Central com Evolution real
(a) parametrizar o nome do projeto da homologação (`HML_PROJECT`, `name:`, política, selftest) e instalar uma **segunda cópia completa** do stack em `/opt/koinon-evolution-pilot` — custo: ~mais 2-3 GB de RAM e mudança nos scripts da homologação, sem prova possível aqui; ou (b) usar o WA-LAB da homologação **existente** num horário combinado, ligando só o piloto à rede `wa-lab` (`HML_WA_LAB_CONTAINER=koinon-evo-pilot-evolution-1`), o que **altera a flag da homologação** e foi proibido neste pedido. Recomendação: depois que a sonda provar pareamento e envio, decidir (b) com janela e rollback (`wa-lab.sh off`), porque (a) altera código da RC. Não executar sem sua ordem.

## 10. Limites desta preparação
Digest da imagem, licença final, `docker compose config`, `cap_drop: [ALL]` na Evolution (se não subir, remova essa linha e anote: endurecimento posterior) e as imagens `postgres:16-alpine`/`redis:7-alpine` (tags, sem digest) **não foram verificados**. O consumo real vem de `pilot.sh status`.


## 11. Evidências da prova real (relatadas pelo operador; executada na VPS, projeto `koinon-evo-pilot`)
Status: **APROVADA** para a Evolution real com o adaptador real. Não observei a execução; os dados abaixo vêm do relato do usuário. Sem telefone, chave, QR ou id de mensagem registrados.
| Verificação | Resultado |
|---|---|
| Evolution API | v2.3.8 (digest fixado pelo `pin`) |
| PostgreSQL e Redis do piloto | saudáveis |
| API com `Origin` autorizado | HTTP 200 |
| API sem chave | HTTP 401 |
| Isolamento dos outros projetos | confirmado (snapshot idêntico) |
| QR Code | gerado pelo `EvolutionProvider` real (sonda) |
| Pareamento | realizado com sucesso (o risco upstream #2437 **não** se manifestou nesta tentativa) |
| Estado | connected |
| Envio individual pelo `EvolutionProvider` | `accepted`, id presente |
| Entrega | mensagem recebida imediatamente no celular de teste |
| Encerramento | celular desconectado após o teste |

**Não provado ainda:** envio pela interface da Central, recebimento de evento pelo webhook do Flask e isolamento entre organizações com Evolution real (§7 e §9; dependem de decisão). Consentimento e demais controles seguem provados só pelo CI.

### Correções no `pilot.sh` após a prova
1. `up` chamava `"$0" verify` (falhava conforme o modo de invocação do script); agora `up` e `verify` chamam a função interna `verify_pilot`.
2. Os `curl` de verificação não enviavam `Origin`, e a Evolution com `CORS_ORIGIN` exato os recusava; agora levam `Origin: http://127.0.0.1:<porta>`.
3. Requisito de Ubuntu registrado em §8.5: `sudo apt-get install -y python3.12-venv`.
`bash -n` passou; a versão corrigida **não foi reexecutada na VPS**.
