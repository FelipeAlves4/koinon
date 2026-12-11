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

## Fase 4 · Ligar a Evolution à API do Salmo23 (**aguarda desenho aprovado**)

A API da homologação roda em rede `core` **sem internet** e a política do Compose recusa redes externas (`policy-check.py`). Para ligar sem enfraquecer isso, o desenho recomendado é: uma rede Docker **interna** dedicada (`koinon-wa-lab`, `--internal`) compartilhada **só** entre a API e a Evolution; a Evolution fica também na rede dela com saída à internet (necessária ao WhatsApp), e a API continua sem internet. Isso exige (a) um override opcional de Compose que a política aceite apenas quando presente, (b) variáveis `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=evolution`, `KOINON_EVOLUTION_ENABLED=true`, `KOINON_EVOLUTION_BASE_URL=http://<nome-do-lab>:8080`, `KOINON_EVOLUTION_ORIGIN`, `KOINON_EVOLUTION_API_KEY`, `KOINON_EVOLUTION_WEBHOOK_SECRET` (≥ 32 caracteres) e `KOINON_EVOLUTION_WEBHOOK_URL=http://api:8000/api/v1/communication/whatsapp/evolution/webhook`, e (c) trocar o provedor global da homologação de Mock para Evolution **durante o teste** (o Mock continua como provedor independente de testes e volta depois). Não executei nada disto: depende do layout que a Fase 0 revelar. Eu preparo o override e os testes quando você devolver as Fases 0 a 3, e peço sua aprovação antes de qualquer mudança no `compose.yaml` ou na política.

## Fase 5 · Prova funcional (depois da Fase 4)

Com o número de teste exclusivo, conta de gestor da organização A e a organização B sintética:

1. Criar conexão (Central de Comunicação → Conectar) → estado `connecting`; o webhook é registrado automaticamente (falha marca o canal `failed`).
2. QR Code na tela, escanear com o aparelho de teste (WhatsApp → Aparelhos conectados) → estado `connected`.
3. Pessoa sintética **com o número de teste** e consentimento ativo → envio individual; no aparelho de teste a mensagem chega; status `sent` → `delivered` → `read` pelos eventos.
4. Responder do aparelho de teste → evento `MESSAGES_UPSERT` no webhook → mensagem recebida no histórico (sem duplicar se reenviado).
5. Repetir o envio com a mesma chave de idempotência → uma só mensagem. Pessoa sem consentimento → recusado.
6. Isolamento: o gestor da organização B não vê o canal, o histórico nem os eventos da A.
7. Desconectar e reconectar; confirmar o estado real.

Evidência a guardar (sem QR, chave, telefone ou texto): estados por etapa, contagens do histórico, resultado do teste de isolamento, horários. Retorno ao estado anterior: desconectar o canal, remover as variáveis da Fase 4 e `up.sh` (Mock volta).

## Limites desta etapa

Sem disparo em massa, sem fallback automático para outro provedor, flags desligadas por padrão, produção intocada. O termo de ciência de riscos (versionado, persistido, auditável) e o onboarding assistido da Meta Cloud ficam para as etapas seguintes, sem atrasar esta demonstração.
