#!/usr/bin/env bash
# Ambiente OPCIONAL WA-META da homologação (Meta Cloud API na Central, WA 02). Nunca é carregado por up.sh, down.sh nem preflight.
# Uso: wa-meta.sh status     somente leitura: estado do perfil, redes, portas, provedor ativo (nomes, nunca valores)
#      wa-meta.sh check      valida wa-meta.env e a política do overlay renderizado (não altera nada)
#      wa-meta.sh on         liga: entrada (meta-in, só o webhook) + saída (meta-out, só graph.facebook.com:443) + api com provedor Cloud
#      wa-meta.sh probe      prova o isolamento: api sem internet direta, saída só para a Meta, entrada só no webhook
#      wa-meta.sh operator <connect|template|pause-all|resume-all> [opções]
#                            roda o comando de operador `flask whatsapp ...` com uma credencial de banco EFÊMERA (veja abaixo)
#      wa-meta.sh off        desliga: remove entrada, saída e redes meta-*, recria a api em Mock (configuração convencional)
# Independente do WA-LAB (Evolution); os dois nunca ficam ligados juntos. Sem prune, sem down -v. O TOKEN da Meta não passa por aqui:
# é digitado uma vez em `flask whatsapp connect` e guardado cifrado no banco.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cmd="${1:-status}"
guard_identity
set_version
[ -f "$HML_ENV" ] || die "falta $HML_ENV: a homologação convencional ainda não foi instalada (up.sh)."

NET_API="${HML_PROJECT}_meta-api"; NET_EDGE="${HML_PROJECT}_meta-edge"; NET_OUT="${HML_PROJECT}_meta-out"
WEBHOOK="/api/v1/communication/whatsapp/cloud/webhook"
dcm() { HML_WA_META=1 dc "$@"; }                      # único ponto que liga o overlay
docker_() { "${DOCKER[@]}" "$@"; }

mval() {
  local line
  line="$(grep -E "^$1=" "$HML_WA_META_ENV" | tail -n 1 || true)"
  line="${line#*=}"; line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}

validate_env() {
  [ -f "$HML_WA_META_ENV" ] && [ ! -L "$HML_WA_META_ENV" ] || die "falta $HML_WA_META_ENV (copie deploy/homologation/env/wa-meta.env.example com modo 600 e preencha)."
  [ "$(stat -c '%a' "$HML_WA_META_ENV")" = "600" ] && [ "$(stat -c '%U' "$HML_WA_META_ENV")" = "$(id -un)" ] \
    || die "wa-meta.env deve ter modo 600 e dono $(id -un) (tem $(stat -c '%a %U' "$HML_WA_META_ENV"))."
  if grep -vE '^(#.*|HML_META_[A-Z_]+=.*|)$' "$HML_WA_META_ENV" >/dev/null; then die "wa-meta.env só pode ter linhas HML_META_*= e comentários."; fi
  local k port key app tok
  for k in HML_META_PORT HML_META_CREDENTIAL_KEY HML_META_APP_SECRET HML_META_VERIFY_TOKEN; do
    [ -n "$(mval "$k")" ] || die "wa-meta.env: $k vazio."
  done
  port="$(mval HML_META_PORT)"; key="$(mval HML_META_CREDENTIAL_KEY)"; app="$(mval HML_META_APP_SECRET)"; tok="$(mval HML_META_VERIFY_TOKEN)"
  [[ "$port" =~ ^[0-9]{4,5}$ ]] && [ "$port" -ge 1024 ] && [ "$port" -le 65535 ] || die "HML_META_PORT deve ser uma porta de 1024 a 65535."
  case " $HML_DENY_PORTS " in *" $port "*) die "HML_META_PORT=$port está na lista de portas proibidas." ;; esac
  [ "$port" != "$(envval HML_EDGE_PORT)" ] || die "HML_META_PORT não pode ser a porta da borda da homologação."
  [[ "$key" =~ ^[A-Za-z0-9+/]{43}=$ ]] || die "HML_META_CREDENTIAL_KEY deve ser 32 bytes em base64 (44 caracteres)."
  [ "${#app}" -ge 16 ] || die "HML_META_APP_SECRET curto (16+ caracteres)."
  [ "${#tok}" -ge 16 ] || die "HML_META_VERIFY_TOKEN curto (16+ caracteres)."
  [ "$app" != "$tok" ] || die "App Secret e token de verificação devem ser diferentes."
  ok "wa-meta.env: modo 600, chaves conhecidas, valores plausíveis (valores não impressos)"
}

# Os arquivos do portão e da saída são lidos sem CAP_DAC_OVERRIDE dentro dos contêineres: precisam de 644.
fix_files() {
  local f
  for f in "$HML_DIR/wa-meta/Caddyfile" "$HML_DIR/wa-meta/egress.conf"; do
    [ -f "$f" ] && [ ! -L "$f" ] || die "arquivo ausente ou link simbólico: $f"
    [ "$(stat -c '%U' "$f")" = "$(id -un)" ] || die "$f não pertence a $(id -un)."
    [ "$(stat -c '%a' "$f")" = "644" ] || { chmod 0644 -- "$f"; ok "permissão de ${f#"$HML_DIR/"} ajustada para 644"; }
  done
}

check_policy() {
  local rendered; rendered="$(mktemp "$HML_STATE_DIR/meta-rendered.XXXXXX")"
  dcm --profile tools config --format json > "$rendered" 2>/dev/null || { rm -f "$rendered"; die "docker compose config falhou com o overlay (wa-meta.env incompleto?)."; }
  python3 "$HML_DIR/policy-check.py" --wa-meta "$rendered" --meta-caddy "$HML_DIR/wa-meta/Caddyfile" --meta-egress "$HML_DIR/wa-meta/egress.conf" \
    --raw "$HML_DIR/compose.wa-meta.yaml" --raw "$HML_DIR/wa-meta/Caddyfile" --raw "$HML_DIR/wa-meta/egress.conf" --env "$HML_DIR/env/wa-meta.env.example" \
    || { rm -f "$rendered"; die "política WA-META violada: nada foi alterado."; }
  rm -f "$rendered"
}

api_provider() { dc exec -T api printenv KOINON_WHATSAPP_CONNECTIONS_PROVIDER 2>/dev/null | tr -d '\r'; }
api_has_meta_env() { dc exec -T api env 2>/dev/null | cut -d= -f1 | grep -qE '^(WHATSAPP_APP_SECRET|WHATSAPP_WEBHOOK_VERIFY_TOKEN|KOINON_WHATSAPP_CLOUD_ENABLED|KOINON_WHATSAPP_CREDENTIAL_KEY)$'; }
svc_id() { docker_ ps -aq --filter "label=com.docker.compose.project=$HML_PROJECT" --filter "label=com.docker.compose.service=$1"; }

case "$cmd" in
status)
  log "Ambiente WA-META da homologação $HML_PROJECT (somente leitura; nenhum valor secreto é impresso)"
  log "provedor ativo da api: $(api_provider || echo '?') | variáveis da Meta na api: $(api_has_meta_env && echo sim || echo não)"
  for s in meta-in meta-out; do
    sid="$(svc_id "$s")"
    if [ -n "$sid" ]; then log "$s: presente ($(docker_ inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$sid"))"; else log "$s: ausente"; fi
  done
  for n in "$NET_API" "$NET_EDGE" "$NET_OUT"; do
    if docker_ network inspect "$n" >/dev/null 2>&1; then log "rede $n: interna=$(docker_ network inspect -f '{{.Internal}}' "$n"), membros: $(docker_ network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$n")"
    else log "rede $n: ausente"; fi
  done
  log "borda da homologação: 127.0.0.1:$(envval HML_EDGE_PORT) (inalterada por este perfil)"
  ;;

check)
  validate_env
  fix_files
  check_policy
  ok "check concluído: nada foi alterado"
  ;;

on)
  validate_env
  fix_files
  [ -n "$(dc ps -q --status running api)" ] || die "a homologação convencional precisa estar no ar (api em execução). Rode up.sh antes."
  [ -z "$(svc_id wa-gw)" ] || die "o WA-LAB está ligado (wa-gw presente): rode wa-lab.sh off antes. Os dois perfis trocam o provedor da api."
  [ "$(api_provider)" = "mock" ] || die "a api não está em Mock (provedor=$(api_provider)): volte à configuração convencional antes."
  check_policy
  # Sobe SÓ saída, entrada e a api (recriada com o provedor Cloud); nenhum outro serviço é tocado, sem build.
  dcm up -d --no-build --no-deps --wait --wait-timeout 180 meta-out meta-in api
  log "Provedor ativo: $(api_provider). Webhook para a Meta: https://<seu-túnel>$WEBHOOK  (túnel do operador -> 127.0.0.1:$(mval HML_META_PORT), só essa rota)."
  log "Próximo passo: wa-meta.sh probe"
  ;;

probe)
  validate_env
  [ -n "$(svc_id meta-in)" ] && [ -n "$(svc_id meta-out)" ] || die "meta-in/meta-out não estão no ar: rode wa-meta.sh on."
  rc=0
  port="$(mval HML_META_PORT)"
  out_ip="$(docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{if eq $k "'"$NET_API"'"}}{{$v.IPAddress}}{{end}}{{end}}' "$(svc_id meta-out)")"
  log "== a partir da api (internet, saída e entrada) =="
  dc exec -T -e "META_OUT_IP=$out_ip" api python - <<'PY' || rc=1
import hashlib, hmac, os, socket, ssl, sys, urllib.error, urllib.request
failed = 0
def report(ok, text):
    global failed
    print(("PASS " if ok else "FAIL ") + text)
    failed |= (not ok)
def status(method, url, data=None, headers=None):
    req = urllib.request.Request(url, method=method, data=data, headers=headers or {})
    try:
        return urllib.request.urlopen(req, timeout=6).status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0
def handshake(host, port, sni):
    try:
        with socket.create_connection((host, port), timeout=8) as raw:
            with ssl.create_default_context().wrap_socket(raw, server_hostname=sni):
                return True
    except Exception:
        return False
# saída
for url in ("https://example.com", "http://1.1.1.1"):
    report(status("GET", url) == 0, f"api sem saída direta para a internet ({url.split('//')[1]})")
resolved = socket.gethostbyname("graph.facebook.com")
report(resolved == os.environ["META_OUT_IP"], "graph.facebook.com resolve para a saída (meta-out) dentro da rede interna")
ok = handshake("graph.facebook.com", 443, "graph.facebook.com") or handshake("graph.facebook.com", 443, "graph.facebook.com")
report(ok, "TLS até a Meta pela saída, com o certificado REAL validado")
report(not handshake("meta-out", 443, "example.com"), "saída recusa qualquer outro nome (SNI example.com)")
for port in (80, 8443, 5432):
    try:
        socket.create_connection(("meta-out", port), timeout=3).close(); closed = False
    except OSError:
        closed = True
    report(closed, f"saída não escuta a porta {port}")
# entrada (da rede interna, direto ao portão)
base = "http://meta-in:9000"
hook = "/api/v1/communication/whatsapp/cloud/webhook"
token, secret = os.environ["WHATSAPP_WEBHOOK_VERIFY_TOKEN"], os.environ["WHATSAPP_APP_SECRET"]
challenge = f"{hook}?hub.mode=subscribe&hub.verify_token={token}&hub.challenge=424242"
report(status("GET", base + challenge) == 200, "desafio com o token correto: 200")
report(status("GET", base + f"{hook}?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1") == 403, "desafio com token errado: 403")
report(status("POST", base + hook, b"{}", {"Content-Type": "application/json"}) == 401, "POST sem assinatura: 401")
body = b'{"object":"whatsapp_business_account","entry":[]}'
sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
report(status("POST", base + hook, body, {"Content-Type": "application/json", "X-Hub-Signature-256": sig}) == 200, "POST com assinatura válida e payload vazio: 200")
bad_sig = "sha256=" + hmac.new(secret.encode(), body + b" ", hashlib.sha256).hexdigest()
report(status("POST", base + hook, body, {"Content-Type": "application/json", "X-Hub-Signature-256": bad_sig}) == 401, "assinatura de outro corpo: 401")
for method, path in (("GET", "/"), ("GET", "/api/v1/health"), ("GET", "/api/v1/communication/organizations"), ("POST", "/api/v1/communication/whatsapp/evolution/webhook"),
                     ("DELETE", hook), ("PUT", hook), ("GET", hook + "/x")):
    code = status(method, base + path, b"{}" if method in ("POST", "PUT") else None)
    report(code in (404, 405), f"{method} {path} não chega à api ({code})")
sys.exit(1 if failed else 0)
PY
  log "== a partir do host (porta de loopback publicada) =="
  hc() { curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$@" || true; }
  t="$(mval HML_META_VERIFY_TOKEN)"
  [ "$(hc "http://127.0.0.1:$port$WEBHOOK?hub.mode=subscribe&hub.verify_token=$t&hub.challenge=77")" = "200" ] && echo "PASS loopback: desafio correto 200" || { echo "FAIL loopback: desafio"; rc=1; }
  [ "$(hc "http://127.0.0.1:$port/")" = "404" ] && echo "PASS loopback: / é 404" || { echo "FAIL loopback: /"; rc=1; }
  [ "$(hc -X POST --data '{}' "http://127.0.0.1:$port$WEBHOOK")" = "401" ] && echo "PASS loopback: POST sem assinatura 401" || { echo "FAIL loopback: POST"; rc=1; }
  pub="$(docker_ inspect -f '{{range $p, $b := .NetworkSettings.Ports}}{{range $b}}{{.HostIp}}:{{.HostPort}} {{end}}{{end}}' "$(svc_id meta-in)")"
  [ "$pub" = "127.0.0.1:$port " ] && echo "PASS meta-in publica somente 127.0.0.1:$port" || { echo "FAIL meta-in publica: $pub"; rc=1; }
  # redes: api e meta-in/meta-out em meta-api (interna); só meta-out tem rede com saída
  for pair in "api:$(dc ps -q api)" "meta-in:$(svc_id meta-in)" "meta-out:$(svc_id meta-out)"; do
    svc="${pair%%:*}"; id="${pair#*:}"
    for n in $(docker_ inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$id"); do
      internal="$(docker_ network inspect -f '{{.Internal}}' "$n")"
      if [ "$svc" = "api" ] && [ "$internal" != "true" ]; then echo "FAIL api: rede $n NÃO é interna"; rc=1
      elif [ "$svc" = "api" ]; then echo "PASS api: rede $n é interna"
      elif [ "$internal" != "true" ]; then echo "PASS $svc: usa a rede $n (com rota externa; esperado para este serviço)"
      else echo "PASS $svc: rede $n é interna"; fi
    done
  done
  [ "$rc" -eq 0 ] && ok "probe: isolamento comprovado" || die "probe: há verificações reprovadas (veja acima)."
  ;;

off)
  # 1. Remove entrada e saída (por rótulo do projeto, sem depender do wa-meta.env).
  for s in meta-in meta-out; do
    sid="$(svc_id "$s")"; [ -z "$sid" ] || { docker_ rm -f "$sid" >/dev/null; ok "$s removido"; }
  done
  # 2. Volta à configuração convencional: a api é recriada SÓ com o compose.yaml padrão (Mock, sem variáveis da Meta).
  dc up -d --no-build --no-deps --wait --wait-timeout 180 api
  # 3. Remove as redes meta-* do projeto (por nome e rótulo; sem prune).
  for n in "$NET_API" "$NET_EDGE" "$NET_OUT"; do
    if docker_ network inspect "$n" >/dev/null 2>&1; then
      [ "$(docker_ network inspect -f '{{ index .Labels "com.docker.compose.project" }}' "$n")" = "$HML_PROJECT" ] || die "a rede $n não pertence ao projeto: recusado."
      docker_ network rm "$n" >/dev/null && ok "rede $n removida"
    fi
  done
  # 4. Confirma.
  prov="$(api_provider)"
  [ "$prov" = "mock" ] || die "a api não voltou ao Mock (provedor=$prov)."
  ! api_has_meta_env || die "a api ainda tem variáveis da Meta."
  [ -z "$(svc_id meta-in)" ] && [ -z "$(svc_id meta-out)" ] || die "entrada ou saída ainda existem."
  ok "WA-META desligado: api em Mock, sem variáveis da Meta, sem entrada, sem saída e sem redes meta-*. wa-meta.env foi preservado (apague-o à mão se não for reusar)."
  ;;

operator)
  # Credencial administrativa do operador SEM guardar segredo: o papel koinon_wa_operator (só EXECUTE nas funções operator_*, sem superusuário,
  # sem bypass de RLS, no máximo 2 conexões) fica SEM login. Aqui ele ganha uma senha aleatória nova só para este comando e volta a nologin
  # ao final (ou se o comando falhar). A senha nunca é impressa, não vai em argumento de processo nem em arquivo: passa por stdin do psql e
  # por variável de ambiente do exec. O token da Meta é digitado no prompt escondido do `connect`.
  shift
  sub="${1:-}"
  case "$sub" in connect|template|pause-all|resume-all) ;; *) die "uso: wa-meta.sh operator <connect|template|pause-all|resume-all> [opções do flask whatsapp]" ;; esac
  validate_env
  [ -n "$(svc_id meta-in)" ] || die "o ambiente WA-META não está ligado (wa-meta.sh on)."
  [ "$(api_provider)" = "cloud" ] || die "a api não está com o provedor Cloud."
  psql_adm() { dc exec -T db psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
  [ "$(psql_adm -c "select to_regprocedure('koinon_whatsapp.operator_pause_all(boolean)') is not null")" = "t" ] || die "a migration da Central WhatsApp não está aplicada."
  # Papel mínimo (idempotente). Sem LOGIN por padrão; só membro do grupo que já tem EXECUTE nas funções operator_*.
  psql_adm >/dev/null <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'koinon_wa_operator') then
    create role koinon_wa_operator nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
  end if;
  alter role koinon_wa_operator nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
  grant koinon_whatsapp_operator to koinon_wa_operator;
end $$;
SQL
  # O DSN (com a senha) chega ao api por stdin -> arquivo 0600 no tmpfs /tmp do contêiner, lido e apagado pelo próprio comando: nunca vai em
  # argumento de processo, em log nem pelo ambiente do host (o sudo descarta o ambiente por env_reset; sem sudo -E, sem mexer no sudoers).
  # Ao sair (inclusive em falha) o papel volta a nologin sem senha e o arquivo, se sobrou, é removido.
  lock_operator() { psql_adm -c "alter role koinon_wa_operator nologin password null" >/dev/null 2>&1 || true; dcm exec -T api rm -f /tmp/.wa-operator-dsn >/dev/null 2>&1 || true; }
  trap lock_operator EXIT
  pw="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf "alter role koinon_wa_operator login password '%s';\n" "$pw" | psql_adm >/dev/null
  printf '%s\n' "postgresql://koinon_wa_operator:${pw}@db:5432/postgres" | dcm exec -T api sh -c 'umask 077; cat > /tmp/.wa-operator-dsn' || die "não consegui entregar a credencial efêmera ao api."
  unset pw
  tty_flag=(); [ -t 0 ] || tty_flag=(-T)
  dcm exec "${tty_flag[@]}" api sh -c 'IFS= read -r KOINON_WHATSAPP_OPERATOR_DATABASE_URL < /tmp/.wa-operator-dsn || exit 1; rm -f /tmp/.wa-operator-dsn; export KOINON_WHATSAPP_OPERATOR_DATABASE_URL; exec flask --app app:create_app whatsapp "$@"' _ "$@"
  lock_operator; trap - EXIT
  [ "$(psql_adm -c "select rolcanlogin from pg_roles where rolname='koinon_wa_operator'")" = "f" ] && ok "credencial do operador revogada (papel sem login)" || die "o papel do operador continua com login: rode wa-meta.sh operator pause-all de novo ou revogue-o à mão."
  ;;

*) die "uso: wa-meta.sh status | check | on | probe | operator | off" ;;
esac
