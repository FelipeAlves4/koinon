# WA 01 · Laboratório Evolution: recuperação, isolamento e prova com número de teste

Escopo: **laboratório isolado** com **um número exclusivo de teste**. Evolution nunca em produção; nada de números de clientes nem dados reais de membros. A Evolution é uma integração **não oficial** (Baileys): pode desconectar, ser bloqueada ou quebrar com atualizações do WhatsApp. A modalidade oficial (Meta Cloud) permanece preservada e é a recomendada; o termo de ciência de riscos versionado é obrigatório antes de qualquer disponibilização comercial da modalidade não oficial (**ainda não implementado**).

Regras de higiene: não cole em canal compartilhado QR Code, `apikey`, valores de variáveis de ambiente, sessões (`creds`), telefones ou texto de mensagens. Os comandos abaixo já filtram; confira antes de compartilhar.

Convenção: `D="sudo docker"` (Docker via sudo). Substitua `<LAB>` pelo nome do contêiner da Evolution que a Fase 0 mostrar.

## Fase 0 · Inspeção somente leitura (não altera nada)

```bash
D="sudo docker"
$D ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' | grep -i -E 'NAMES|evolution|redis|postgres'
$D volume ls --format '{{.Name}}' | grep -i evolution
$D network ls --format '{{.Name}}\t{{.Driver}}\t{{.Internal}}' | grep -i -E 'evolution|wa'
sudo ss -ltn | grep -E ':8080\b' || echo "nada escutando em :8080 no host"
```

Interpretação: a Evolution não deve ter portas publicadas em `0.0.0.0`; só `127.0.0.1:…` ou nenhuma.

## Fase 1 · Por que saiu com `Exited (1)` (somente leitura, antes de recriar qualquer coisa)

```bash
$D inspect -f 'exit={{.State.ExitCode}} oom={{.State.OOMKilled}} erro="{{.State.Error}}" fim={{.State.FinishedAt}} reinicios={{.RestartCount}} imagem={{.Config.Image}}' <LAB>
$D inspect -f '{{range .Config.Env}}{{println .}}{{end}}' <LAB> | cut -d= -f1 | sort      # SÓ nomes das variáveis, nunca valores
$D inspect -f '{{range .Mounts}}{{.Type}} {{.Name}} -> {{.Destination}}{{println}}{{end}}' <LAB>
$D logs --tail 80 <LAB> 2>&1 | sed -E 's/[A-Za-z0-9_+\/=-]{24,}/[REDACTED]/g; s/\+?[0-9]{10,}/[FONE]/g'
free -m | head -2; df -h /var/lib/docker | tail -1
```

Causas mais comuns a procurar no trecho filtrado: dependência indisponível (banco/Redis do laboratório parados), variável obrigatória ausente (compare **só os nomes** com a documentação da imagem usada), migração do Prisma falhando, porta em uso, falta de memória (`oom=true`). **Não recrie contêiner, não apague volume e não use `down -v`.** Cole o resultado filtrado desta fase e eu indico a correção mínima.

## Fase 2 · Recuperação segura (somente depois de ler a Fase 1)

1. **Backup antes de mexer** (volumes do laboratório, só leitura nos originais):

```bash
sudo install -d -m 700 /opt/koinon-hml/backups/evolution-lab
for v in $($D volume ls --format '{{.Name}}' | grep -i evolution); do
  $D run --rm -v "$v":/v:ro -v /opt/koinon-hml/backups/evolution-lab:/b alpine sh -c "tar -C /v -cf /b/$v-$(date +%Y%m%d%H%M).tar ."
done
sudo ls -l /opt/koinon-hml/backups/evolution-lab
```

2. Corrigir **só a causa** achada (por exemplo, subir antes o banco/Redis do laboratório e depois `$D start <LAB>`). Confirmar: `$D ps --filter name=<LAB> --format '{{.Status}}'` e `$D logs --tail 30 <LAB>` filtrado como acima.

## Fase 3 · Isolamento (verificação; deve ser tudo "ok")

```bash
$D port <LAB> || echo "nenhuma porta publicada (ok)"          # só 127.0.0.1:… é aceitável
sudo ss -ltn | grep -E ':8080\b' | grep -v '127.0.0.1' && echo "EXPOSTO: pare" || echo "ok: sem escuta fora do loopback"
sudo tailscale serve status; sudo tailscale funnel status      # a Evolution NÃO pode aparecer; Funnel deve estar vazio
$D inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' <LAB>
```

Painel administrativo e API da Evolution **nunca** públicos. O QR Code do pareamento é gerado pela API do Salmo23 (`POST …/channels/{id}/pairing`) e mostrado só ao gestor logado na origem privada (Tailscale); a chave da Evolution fica só no servidor.

## Fase 4 · Ligar a Evolution à API do Salmo23 (perfil WA-LAB, implementado; **nada foi executado na VPS**)

Pré-requisito: Docker Compose 2.17 ou mais novo (`--env-file` repetido; confira com `docker compose version`); a homologação está atualizada para o SHA aprovado que contém o perfil (ver o commit da branch `launch/px-06-stabilization` informado na entrega) e **no ar** (`up.sh`). A Evolution do laboratório continua exatamente como está: `CORS_ORIGIN=http://127.0.0.1:18080` já autorizado, publicada só em loopback. **Não altere o CORS nem a porta da homologação.**

1. Crie os segredos do perfil, fora do `hml.env` (modo 600; nenhum valor vai para chat, log ou Git):
   ```bash
   cd /opt/koinon-hml/app/deploy/homologation
   install -m 600 env/wa-lab.env.example /opt/koinon-hml/config/wa-lab.env
   nano /opt/koinon-hml/config/wa-lab.env
   ```
   - `HML_WA_LAB_CONTAINER`: nome do contêiner da Evolution (o do `docker ps`).
   - `HML_WA_EVOLUTION_ORIGIN=http://127.0.0.1:18080` (a origem **já autorizada**; `BASE_URL` é independente: o Salmo23 fala com o portão interno, não com essa origem).
   - `HML_WA_EVOLUTION_API_KEY`: a chave global da Evolution (cole no editor; não use `echo`/argumento de linha de comando).
   - `HML_WA_WEBHOOK_SECRET`: gere com `python3 -c "import secrets; print(secrets.token_urlsafe(48))"` e cole no editor.
2. Valide sem alterar nada (política do overlay, modo/dono dos arquivos, e que a Evolution está em loopback, fora do projeto e sem coincidir com a porta da borda):
   ```bash
   bash wa-lab.sh check
   ```
3. Ligue (sobe só o portão `wa-gw` e recria só a `api` com provedor Evolution; conecta a Evolution à rede interna `koinon-hml_wa-lab`; nenhum outro serviço e nenhum dado da Evolution é tocado):
   ```bash
   bash wa-lab.sh on
   ```
4. Prove o isolamento (a partir da rede `wa-lab`, que é a posição da Evolution, e a partir da `api`):
   ```bash
   bash wa-lab.sh probe
   ```
   Esperado: tudo `PASS`. A Evolution só alcança o portão, e o portão só encaminha `POST` no caminho do webhook; a `api` não tem internet nem rota direta à Evolution.
5. O Salmo23 registra o webhook ao **criar o canal** (`http://wa-gw:9000/api/v1/communication/whatsapp/evolution/webhook`, com o segredo no cabeçalho `x-salmo23-webhook-secret`). A instância `salmo23-piloto` que você criou direto na Evolution **não é gerenciada pelo Salmo23**: o pareamento da Fase 5 acontece numa instância criada pelo próprio Salmo23 (ou você a associa à parte, fora deste escopo). Se a Evolution recusar o destino de webhook interno (`http://wa-gw:9000/...`, nome sem ponto), o canal fica `FAILED` e nada é enviado: me mande o código de erro (sem a chave) e eu ajusto o nome/alias do portão.
6. Estado a qualquer momento (somente leitura): `bash wa-lab.sh status`.
7. **Desligar** (volta à configuração convencional: Mock, sem variáveis Evolution, sem portão, sem redes `wa-*`; não para nem recria a Evolution, só a desconecta da rede):
   ```bash
   bash wa-lab.sh off
   ```
   `down.sh` e `up.sh` nunca carregam o perfil; um `up.sh` posterior já devolve a api ao Mock (rode `wa-lab.sh off` depois para remover o portão e as redes que restarem).

Garantias provadas no CI (etapa `wa-lab`, com um **dublê** da Evolution, sem WhatsApp nem internet): política estática do overlay e do portão; a política padrão **reprova** o overlay; recusas de `wa-lab.sh` (sem env, modo errado, contêiner inexistente, porta fora do loopback); a Evolution só enxerga o portão através da rede `wa-lab`; o portão só aceita `POST` do webhook e, no outro sentido, só as operações permitidas; a API não tem internet nem resolve a Evolution; chave e segredo não aparecem nos logs; `off` restaura o runtime convencional sem alterar volumes/instância Evolution. Este teste usa dublê: não valida egress real, pareamento ou envio pelo WhatsApp. O perfil da Central por canal mantém Mock e simulação desligados, e o seletor global legado fica inerte. Para o stack com Evolution real, siga o [`runbook WA02`](wa02-evolution-real-homologation.md), inclusive preflight e firewall de egress.

## Fase 5 · Prova funcional (depois da Fase 4)

Com o número de teste exclusivo, conta de gestor da organização A e a organização B sintética:

1. Criar conexão (Central de Comunicação → Conectar) → estado `connecting`; o webhook é registrado automaticamente (falha marca o canal `failed`).
2. QR Code na tela, escanear com o aparelho de teste (WhatsApp → Aparelhos conectados) → estado `connected`.
3. Pessoa sintética **com o número de teste** e consentimento ativo → envio individual; no aparelho de teste a mensagem chega; status `sent` → `delivered` → `read` pelos eventos.
4. Responder do aparelho de teste → evento `MESSAGES_UPSERT` no webhook → mensagem recebida no histórico (sem duplicar se reenviado).
5. Repetir o envio com a mesma chave de idempotência → uma só mensagem. Pessoa sem consentimento → recusado.
6. Isolamento: o gestor da organização B não vê o canal, o histórico nem os eventos da A.
7. Desconectar e reconectar; confirmar o estado real.

Evidência a guardar (sem QR, chave, telefone ou texto): estados por etapa, contagens do histórico, resultado do teste de isolamento, horários. Retorno ao estado anterior: desconectar o canal e `bash wa-lab.sh off` (Mock volta).

## Limites desta etapa

Sem disparo em massa, sem fallback automático para outro provedor, flags desligadas por padrão, produção intocada. O termo de ciência de riscos (versionado, persistido, auditável) e o onboarding assistido da Meta Cloud ficam para as etapas seguintes, sem atrasar esta demonstração.

## Evolution para as igrejas, sem prazo (2026-12-24)

O gestor aceita o aviso de risco na Central de Comunicação (aba Conexões) e conecta sozinho. Não há validade para renovar. A versão do aviso fica em `koinon_private.evolution_terms_version()`; ao mudar o texto, suba a versão e a data usada no teste SQL.

Para publicar: aplicar a migration `20261231130000_evolution_self_service.sql` antes do app e manter ligadas no servidor `KOINON_EVOLUTION_ENABLED`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED`, `KOINON_EVOLUTION_SINGLE_SEND_ENABLED` e `KOINON_EVOLUTION_CAMPAIGNS_ENABLED`.

Para bloquear uma igreja (abuso, pedido do cliente), o operador grava `enabled = false` em `koinon_whatsapp.evolution_campaign_pilots`; o bloqueio vence o aceite.
