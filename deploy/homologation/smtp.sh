#!/usr/bin/env bash
# SMTP da HOMOLOGAÇÃO (koinon-hml): Resend por um relé de saída fixo, confirmação de e-mail obrigatória, modelos em português.
# NADA aqui toca produção. Nunca é chamado por up.sh/down.sh/preflight. A chave da API é digitada UMA vez, oculta, e só vai para
# $HML_ENV (modo 600, fora do Git): nunca é argumento, variável exportada, log, histórico do shell ou saída.
# Uso (uma etapa por vez, nesta ordem):
#   smtp.sh status        somente leitura: o que está configurado (sem valores secretos), relé, contas existentes
#   smtp.sh backup        copia hml.env (modo 600) para state/backups/ e imprime o caminho e o sha256
#   smtp.sh relay on      sobe o relé (só smtp.resend.com:587 + os 2 modelos de e-mail) e o liga à rede interna
#   smtp.sh configure     pede a chave (oculta) e grava HML_SMTP_*; exige backup recente; confirmação obrigatória (autoconfirm=false)
#   smtp.sh apply         recria SÓ o Auth com a nova configuração e prova pelas configurações públicas dele
#   smtp.sh test-send <seu-email-real>   cadastra uma sonda e envia 2 e-mails reais (confirmação + recuperação)
#   smtp.sh test-cleanup  remove a sonda criada (só aceita usuários marcados como sonda)
#   smtp.sh check         somente leitura: modelos acessíveis na rede interna, permissão do hml.env, relé
#   smtp.sh tls-check     prova, sem credenciais, que o certificado REAL do smtp.resend.com chega pelo relé e a validação padrão passa
#   smtp.sh evidence <email>  somente leitura: e-mail confirmado? já entrou? quantos vínculos ativos? (prova de aceite)
#   smtp.sh rollback      restaura o hml.env do último backup, recria o Auth (volta a autoconfirmar) e desliga o relé
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cmd="${1:-status}"
guard_identity
set_version
[ -f "$HML_ENV" ] && [ ! -L "$HML_ENV" ] || die "falta $HML_ENV (a homologação ainda não foi instalada com up.sh)."

RELAY="${HML_PROJECT}-smtp-relay"; NET_CORE="${HML_PROJECT}_core"; NET_OUT="${HML_PROJECT}_smtp-egress"
BACKUPS="$HML_STATE_DIR/backups"; PROBE_ID="$HML_STATE_DIR/smtp-probe.id"; PRE_CONFIG="$HML_STATE_DIR/smtp-pre-config.path"
SMTP_HOST="smtp.resend.com"; SMTP_PORT="587"; SMTP_USER="resend"
SMTP_FROM="acesso@mail.salmo23.tech"; SMTP_NAME="Salmo23"
TPL_BASE="http://hml-mail:8081"
docker_() { "${DOCKER[@]}" "$@"; }
relay_up() { [ "$(docker_ inspect -f '{{.State.Running}}' "$RELAY" 2>/dev/null || true)" = "true" ]; }

env_mode_ok() { [ "$(stat -c '%a %U' "$HML_ENV")" = "600 $(id -un)" ]; }
# Os dois modelos precisam estar acessíveis NA REDE INTERNA (é por ali que o Auth os busca) e já apontar para o app, não para o GoTrue.
templates_ok() {
  local name
  for name in confirmation recovery; do
    dc exec -T web node -e "fetch('http://hml-mail:8081/$name.html',{signal:AbortSignal.timeout(5000)}).then(async r=>{const t=await r.text();process.exit(r.status===200&&t.includes('token_hash={{ .TokenHash }}')&&!t.includes('ConfirmationURL')?0:1)},()=>process.exit(1))" || return 1
  done
}
auth_settings() {   # JSON público do Auth (sem segredos), lido de dentro da rede interna
  dc exec -T web node -e "fetch('http://auth:9999/settings',{headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}}).then(r=>r.json()).then(j=>console.log(JSON.stringify({autoconfirm:j.mailer_autoconfirm,disable_signup:j.disable_signup})),()=>process.exit(1))"
}

case "$cmd" in
status)
  log "== hml.env (somente nomes e valores não secretos; a chave nunca é impressa) =="
  for k in HML_APP_ORIGIN HML_AUTH_AUTOCONFIRM HML_SMTP_HOST HML_SMTP_PORT HML_SMTP_USER HML_SMTP_ADMIN_EMAIL HML_SMTP_SENDER_NAME HML_MAIL_TEMPLATE_CONFIRMATION HML_MAIL_TEMPLATE_RECOVERY; do
    printf '  %-34s %s\n' "$k" "$(envval "$k")"
  done
  printf '  %-34s %s\n' "HML_SMTP_PASS" "$([ -n "$(envval HML_SMTP_PASS)" ] && echo '(definida)' || echo '(vazia)')"
  printf '  %-34s %s\n' "permissão do hml.env" "$(stat -c '%a %U' "$HML_ENV") $(env_mode_ok && echo '(ok: 600)' || echo '(ERRADO: deve ser 600)')"
  log "== relé =="; if relay_up; then ok "$RELAY em execução"; else log "  desligado"; fi
  log "== Auth em execução =="; auth_settings || warn "Auth não respondeu (a homologação está no ar?)"
  log "== contas existentes (apenas contagens) =="
  dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "select count(*) filter (where email_confirmed_at is null) as nao_confirmadas, count(*) as total from auth.users" || warn "sem acesso ao banco"
  log "== backups =="; ls -1t "$BACKUPS" 2>/dev/null | head -n 5 || true
  ;;

backup)
  mkdir -p "$BACKUPS"; chmod 700 "$BACKUPS"
  out="$BACKUPS/hml.env.$(date -u +%Y%m%dT%H%M%SZ)"
  cp -p "$HML_ENV" "$out"; chmod 600 "$out"
  ( cd "$BACKUPS" && sha256sum "$(basename "$out")" | tee "$(basename "$out").sha256" )
  ok "backup do hml.env: $out (modo 600; contém segredos, nunca copie para o Git nem para chat)"
  ;;

relay)
  sub="${2:-}"
  case "$sub" in
  on)
    docker_ network inspect "$NET_CORE" >/dev/null 2>&1 || die "a rede $NET_CORE não existe: suba a homologação (up.sh) antes."
    docker_ network inspect "$NET_OUT" >/dev/null 2>&1 || docker_ network create --label koinon.hml=smtp-relay "$NET_OUT" >/dev/null
    if relay_up; then ok "relé já está em execução"; exit 0; fi
    relay_abort() {   # falhou antes de ligar à rede interna: mostra o log, remove o contêiner e a rede de saída, e aborta
      docker_ logs --tail 20 "$RELAY" >&2 2>&1 || true
      docker_ rm -f "$RELAY" >/dev/null 2>&1 || true; docker_ network rm "$NET_OUT" >/dev/null 2>&1 || true
      die "$1"
    }
    docker_ rm -f "$RELAY" >/dev/null 2>&1 || true
    # O contêiner roda como 101:101 e só enxerga o que é legível por 101. Os arquivos montados NÃO vêm do checkout (o umask 077 dos scripts e
    # de quem fez o checkout os deixa em 600/700, ilegíveis para o 101): são copiados para state/ com modo explícito (arquivos 0644, pastas 0755).
    relay_dir="$HML_STATE_DIR/smtp-relay"
    install -d -m 0755 "$relay_dir" "$relay_dir/templates"
    install -m 0644 "$HML_DIR/smtp/nginx.conf" "$relay_dir/nginx.conf"
    install -m 0644 "$HML_REPO/supabase/templates/confirmation.html" "$HML_REPO/supabase/templates/recovery.html" "$relay_dir/templates/"
    # Sistema de arquivos somente leitura; tudo o que o nginx escreve fica em tmpfs DO usuário 101 (modo 0700): /tmp (pid) e /var/cache/nginx (temporários).
    # Sem root, sem capabilities, sem porta publicada no host. Entrypoint próprio: pula os scripts do entrypoint da imagem (que supõem root).
    docker_ run -d --name "$RELAY" --label koinon.hml=smtp-relay --restart no --network "$NET_OUT" \
      --read-only --cap-drop ALL --security-opt no-new-privileges:true --user 101:101 \
      --sysctl net.ipv4.ip_unprivileged_port_start=0 --memory 48m --pids-limit 32 --cpus 0.10 \
      --tmpfs /tmp:rw,noexec,nosuid,size=8m,uid=101,gid=101,mode=0700 \
      --tmpfs /var/cache/nginx:rw,noexec,nosuid,size=4m,uid=101,gid=101,mode=0700 \
      -v "$relay_dir/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$relay_dir/templates:/usr/share/nginx/mail-templates:ro" \
      --entrypoint nginx nginx:1.27.5-alpine -c /etc/nginx/nginx.conf >/dev/null || relay_abort "não consegui iniciar o contêiner do relé."
    # 'daemon off;' vem SÓ do nginx.conf (repeti-lo em -g seria diretiva duplicada). Só liga à rede interna depois de provar que subiu limpo.
    sleep 3
    relay_up || relay_abort "o relé não ficou em execução."
    if docker_ logs "$RELAY" 2>&1 | grep -E '\[(emerg|alert|crit)\]' >&2; then relay_abort "o relé registrou erro de inicialização (acima); removido, nada foi ligado à rede interna."; fi
    # Nas redes internas do projeto o relé responde por smtp.resend.com (o Auth valida o certificado REAL por este nome) e por hml-mail (modelos).
    docker_ network connect --alias "$SMTP_HOST" --alias hml-mail "$NET_CORE" "$RELAY" || relay_abort "não consegui ligar o relé à rede $NET_CORE."
    relay_up || relay_abort "o relé parou ao ser ligado à rede interna."
    ok "relé ligado: só $SMTP_HOST:$SMTP_PORT e os modelos de e-mail"
    ;;
  off)
    docker_ rm -f "$RELAY" >/dev/null 2>&1 || true; docker_ network rm "$NET_OUT" >/dev/null 2>&1 || true
    ok "relé removido (o Auth deixa de conseguir enviar e-mail)"
    ;;
  *) die "uso: smtp.sh relay <on|off>" ;;
  esac
  ;;

configure)
  env_mode_ok || die "$HML_ENV deve ter modo 600 e dono $(id -un)."
  latest="$(ls -1t "$BACKUPS"/hml.env.2* 2>/dev/null | grep -v '\.sha256$' | head -n 1 || true)"
  [ -n "$latest" ] && [ -n "$(find "$latest" -mmin -60 2>/dev/null)" ] || die "faça 'smtp.sh backup' antes (backup com menos de 60 min)."
  relay_up || die "ligue o relé antes: smtp.sh relay on"
  templates_ok || die "os modelos de e-mail não estão acessíveis em http://hml-mail:8081 (confira: o checkout atual tem supabase/templates e o relé está na rede core)."
  [ -n "$(envval HML_APP_ORIGIN)" ] || die "HML_APP_ORIGIN vazio no hml.env."
  [ -t 0 ] || die "rode em um terminal interativo (a chave é digitada oculta)."
  printf 'Cole a API Key do Resend e tecle Enter (nada é exibido): '
  IFS= read -rs key || die "leitura cancelada"; printf '\n'
  [[ "$key" =~ ^re_[A-Za-z0-9_]{16,}$ ]] || { unset key; die "formato inesperado (a chave do Resend começa com re_). Nada foi gravado."; }
  tmp="$(mktemp "$HML_CONFIG_DIR/.hml.env.XXXXXX")"; chmod 600 "$tmp"
  # O Python lê os valores do ambiente do PRÓPRIO processo (não de argumento) e reescreve só as chaves abaixo, preservando o resto, na ordem.
  HML_NEW_PASS="$key" HML_SRC="$HML_ENV" HML_DST="$tmp" HML_NEW_HOST="$SMTP_HOST" HML_NEW_PORT="$SMTP_PORT" HML_NEW_USER="$SMTP_USER" \
  HML_NEW_FROM="$SMTP_FROM" HML_NEW_NAME="$SMTP_NAME" HML_NEW_TPL="$TPL_BASE" python3 - <<'PY'
import os
new = {"HML_AUTH_AUTOCONFIRM": "false", "HML_SMTP_HOST": os.environ["HML_NEW_HOST"], "HML_SMTP_PORT": os.environ["HML_NEW_PORT"],
       "HML_SMTP_USER": os.environ["HML_NEW_USER"], "HML_SMTP_PASS": os.environ["HML_NEW_PASS"], "HML_SMTP_ADMIN_EMAIL": os.environ["HML_NEW_FROM"],
       "HML_SMTP_SENDER_NAME": os.environ["HML_NEW_NAME"], "HML_MAIL_TEMPLATE_CONFIRMATION": os.environ["HML_NEW_TPL"] + "/confirmation.html",
       "HML_MAIL_TEMPLATE_RECOVERY": os.environ["HML_NEW_TPL"] + "/recovery.html"}
seen, out = set(), []
for line in open(os.environ["HML_SRC"], encoding="utf-8").read().splitlines():
    key = line.split("=", 1)[0]
    if key in new and "=" in line and not line.lstrip().startswith("#"):
        out.append(f"{key}={new[key]}"); seen.add(key)
    else:
        out.append(line)
out += [f"{k}={v}" for k, v in new.items() if k not in seen]
open(os.environ["HML_DST"], "w", encoding="utf-8").write("\n".join(out) + "\n")
PY
  unset key
  # O backup que o rollback restaura é SEMPRE o feito antes desta configuração (não o "mais recente").
  printf '%s\n' "$latest" > "$PRE_CONFIG"
  mv -f "$tmp" "$HML_ENV"; chmod 600 "$HML_ENV"; env_mode_ok || die "$HML_ENV ficou com permissão errada (esperado 600)."
  ok "SMTP gravado em $HML_ENV (chave não exibida). Contas de teste já existentes continuam confirmadas; só NOVOS cadastros exigem e-mail. Próximo: smtp.sh apply"
  ;;

apply)
  relay_up || die "ligue o relé antes: smtp.sh relay on"
  env_mode_ok || die "$HML_ENV deve ter modo 600 e dono $(id -un)."
  [ "$(envval HML_AUTH_AUTOCONFIRM)" = "false" ] && [ -n "$(envval HML_SMTP_PASS)" ] || die "rode 'smtp.sh configure' antes."
  templates_ok || die "os modelos de e-mail não estão acessíveis na rede interna."
  dc up -d --no-deps auth
  for _ in $(seq 1 30); do auth_settings >/dev/null 2>&1 && break; sleep 2; done
  settings="$(auth_settings)" || die "o Auth não voltou a responder (veja: dc logs auth, sem segredos)."
  log "Auth: $settings"
  case "$settings" in *'"autoconfirm":false'*) ok "confirmação de e-mail obrigatória ativa" ;; *) die "o Auth ainda está com autoconfirmação ligada." ;; esac
  ;;

test-send)
  addr="${2:-}"; [[ "$addr" =~ ^[^[:space:]@\<\>]+@[^[:space:]@\<\>]+\.[^[:space:]@\<\>]+$ ]] || die "uso: smtp.sh test-send <seu-email-real>"
  relay_up || die "o relé está desligado."
  out="$(dc --profile tools run --rm -T -e MODE=send -e HML_PROBE_EMAIL="$addr" tools node /scripts/smtp-probe.mjs)" || { printf '%s\n' "$out" >&2; die "a sonda falhou (a chave do Resend, o domínio ou o relé podem estar errados)."; }
  printf '%s\n' "$out"
  id="$(printf '%s\n' "$out" | sed -n 's/.* id=\([0-9a-f-]\{36\}\).*/\1/p' | head -n 1)"
  [ -z "$id" ] || { umask 077; printf '%s\n' "$id" > "$PROBE_ID"; }
  ok "agora confira a caixa de entrada e o spam: 2 e-mails de acesso@mail.salmo23.tech. Depois: smtp.sh test-cleanup"
  ;;

test-cleanup)
  [ -s "$PROBE_ID" ] || die "nenhuma sonda registrada em $PROBE_ID."
  dc --profile tools run --rm -T -e MODE=cleanup -e HML_PROBE_ID="$(cat "$PROBE_ID")" tools node /scripts/smtp-probe.mjs && rm -f "$PROBE_ID"
  ;;

check)
  env_mode_ok && ok "hml.env: permissão 600" || die "hml.env com permissão errada"
  relay_up && ok "relé em execução" || die "relé desligado"
  # Postura de segurança do contêiner em execução: usuário, rootfs somente leitura, sem capabilities, sem privilégio, sem porta publicada.
  [ "$(docker_ inspect -f '{{.Config.User}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.CapDrop}}|{{.HostConfig.CapAdd}}|{{.HostConfig.Privileged}}|{{len .HostConfig.PortBindings}}' "$RELAY")" = "101:101|true|[ALL]|[]|false|0" ] \
    && ok "relé: usuário 101:101, rootfs somente leitura, cap_drop ALL, sem privilégio, sem portas publicadas" || die "postura do relé diferente da esperada (rode: docker inspect $RELAY)"
  [ -z "$(docker_ logs "$RELAY" 2>&1 | grep -E '\[(emerg|alert|crit)\]' || true)" ] && ok "relé: sem erros graves no log" || die "o log do relé tem erro grave"
  templates_ok && ok "modelos acessíveis pela rede interna e apontando para o app" || die "modelos inacessíveis ou desatualizados"
  ;;

evidence)
  addr="${2:-}"; [[ "$addr" =~ ^[^[:space:]@\<\>\'\"]+@[^[:space:]@\<\>\'\"]+\.[^[:space:]@\<\>\'\"]+$ ]] || die "uso: smtp.sh evidence <email>"
  # Somente leitura, para a prova de aceite: sem hash de senha, sem token. Mostra só estados.
  printf '%s\n' "select (u.email_confirmed_at is not null) as email_confirmado, (u.last_sign_in_at is not null) as ja_entrou, (select count(*) from public.organization_memberships m where m.user_id = u.id and m.active) as vinculos_ativos from auth.users u where lower(u.email) = lower(:'e')" \
    | dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -v "e=$addr" -P footer=off
  ;;

tls-check)
  relay_up || die "o relé está desligado."
  dc --profile tools run --rm -T tools node /scripts/smtp-tls-check.mjs
  ;;

rollback)
  latest="$(cat "$PRE_CONFIG" 2>/dev/null || ls -1t "$BACKUPS"/hml.env.2* 2>/dev/null | grep -v '\.sha256$' | head -n 1 || true)"
  [ -n "$latest" ] && [ -f "$latest" ] || die "não há backup em $BACKUPS."
  ( cd "$BACKUPS" && sha256sum -c "$(basename "$latest").sha256" >/dev/null ) || die "checksum do backup não confere."
  cp -p "$latest" "$HML_ENV"; chmod 600 "$HML_ENV"; env_mode_ok || die "$HML_ENV ficou com permissão errada (esperado 600)."
  dc up -d --no-deps auth
  docker_ rm -f "$RELAY" >/dev/null 2>&1 || true; docker_ network rm "$NET_OUT" >/dev/null 2>&1 || true
  ok "restaurado: $(basename "$latest"); Auth recriado com a configuração anterior; relé removido. (Usuários criados enquanto a confirmação era obrigatória continuam existindo.)"
  ;;

*) die "uso: smtp.sh status | backup | relay on|off | check | tls-check | evidence <email> | configure | apply | test-send <email> | test-cleanup | rollback" ;;
esac
