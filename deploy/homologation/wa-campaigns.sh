#!/usr/bin/env bash
# Runtime assíncrono de campanhas Evolution da homologação. Exige wa-lab.sh on prévio.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cmd="${1:-status}"
guard_identity
set_version
[ -f "$HML_ENV" ] || die "falta $HML_ENV."
[ -f "$HML_WA_LAB_ENV" ] || die "falta $HML_WA_LAB_ENV; ligue primeiro o laboratório Evolution."

NET_BROKER="${HML_PROJECT}_wa-campaign-broker"
NET_GATEWAY="${HML_PROJECT}_wa-worker-gateway"
dcc() { HML_WA_LAB=1 HML_WA_CAMPAIGNS=1 dc "$@"; }
walcval() {
  local line
  line="$(grep -E "^$1=" "$HML_WA_CAMPAIGNS_ENV" | tail -n 1 || true)"
  line="${line#*=}"; line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}
validate_env() {
  [ -f "$HML_WA_CAMPAIGNS_ENV" ] && [ ! -L "$HML_WA_CAMPAIGNS_ENV" ] || die "falta $HML_WA_CAMPAIGNS_ENV."
  [ "$(stat -c '%a' "$HML_WA_CAMPAIGNS_ENV")" = 600 ] && [ "$(stat -c '%U' "$HML_WA_CAMPAIGNS_ENV")" = "$(id -un)" ] \
    || die "wa-campaigns.env deve ser modo 600 e pertencer a $(id -un)."
  if grep -vE '^(#.*|HML_WA_CAMPAIGN_[A-Z_]+=.*|)$' "$HML_WA_CAMPAIGNS_ENV" >/dev/null; then
    die "wa-campaigns.env só pode conter HML_WA_CAMPAIGN_*= e comentários."
  fi
  local password
  password="$(walcval HML_WA_CAMPAIGN_BROKER_PASSWORD)"
  [[ "$password" =~ ^[A-Za-z0-9_-]{32,}$ ]] || die "HML_WA_CAMPAIGN_BROKER_PASSWORD precisa ser base64url, com 32+ caracteres."
  ok "segredo do broker presente (valor não exibido)"
}
reuse_compatible_backend_image() {
  local target="koinon-hml/backend:$HML_VERSION" api_id image_ref image_tag revision resolved current_tree image_tree
  "${DOCKER[@]}" image inspect "$target" >/dev/null 2>&1 && return 0
  api_id="$(dc ps -q --status running api 2>/dev/null | head -n 1)"
  [ -n "$api_id" ] || die "imagem backend $target ausente e não há API ativa para validar reutilização."
  image_ref="$("${DOCKER[@]}" inspect -f '{{.Config.Image}}' "$api_id" 2>/dev/null || true)"
  image_tag="${image_ref##*:}"
  [[ "$image_tag" =~ ^[a-f0-9]{12,40}$ ]] || die "imagem backend aprovada ausente; referência atual da API não é uma revisão Git verificável."
  revision="$("${DOCKER[@]}" image inspect -f '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image_ref" 2>/dev/null || true)"
  [ "$revision" = "$image_tag" ] || die "imagem backend da API sem label de revisão correspondente; recuso reutilização."
  resolved="$(git -C "$HML_REPO" rev-parse --verify "$revision^{commit}" 2>/dev/null || true)"
  [ -n "$resolved" ] || die "revisão da imagem backend não existe neste checkout; recuso reutilização."
  current_tree="$(git -C "$HML_REPO" rev-parse "HEAD:backend" 2>/dev/null || true)"
  image_tree="$(git -C "$HML_REPO" rev-parse "$resolved:backend" 2>/dev/null || true)"
  [ -n "$current_tree" ] && [ "$current_tree" = "$image_tree" ] \
    || die "a imagem backend existente não corresponde ao conteúdo atual de backend/; faça o build aprovado antes de ligar campanhas."
  HML_VERSION="$image_tag"
  export HML_VERSION
  ok "reutilizando imagem backend aprovada $image_tag (árvore backend idêntica; sem rebuild)"
}

case "$cmd" in
  status)
    log "Runtime de campanhas Evolution (somente leitura)"
    for svc in campaign-broker campaign-results campaign-worker campaign-scheduler; do
      ids="$(dcc ps -q "$svc" 2>/dev/null || true)"
      [ -n "$ids" ] && log "$svc: $(dcc ps --format '{{.State}}' "$svc" | tr '\n' ' ')" || log "$svc: ausente"
    done
    ;;
  check)
    validate_env
    reuse_compatible_backend_image
    [ -n "$(dc ps -q --status running api)" ] || die "homologação convencional ausente."
    [ -n "$(HML_WA_LAB=1 dc ps -q --status running wa-gw 2>/dev/null)" ] || die "wa-gw ausente; execute wa-lab.sh on antes."
    rendered="$(umask 077; mktemp "$HML_STATE_DIR/wa-campaign-rendered.XXXXXX")" \
      || die "não foi possível criar arquivo temporário de verificação."
    trap 'rm -f -- "$rendered"' EXIT
    chmod 600 -- "$rendered" || die "não foi possível proteger o arquivo temporário de verificação."
    dcc config --format json > "$rendered" || die "Compose inválido."
    if ! python3 - "$rendered" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as f:
    c=json.load(f)
services=c["services"]
expected={"campaign-broker","campaign-results","campaign-worker","campaign-scheduler","wa-gw","api"}
assert expected <= services.keys(), f"serviços ausentes: {expected-services.keys()}"
for n in ("campaign-broker","campaign-results","campaign-worker","campaign-scheduler","wa-gw"):
    assert not services[n].get("ports"), f"porta publicada em {n}"
    mounts=services[n].get("tmpfs", []) or []
    if isinstance(mounts, dict): mounts=[{"target":k, "options":v} for k,v in mounts.items()]
    for mount in mounts:
        path=mount.split(":",1)[0] if isinstance(mount,str) else mount.get("target","")
        assert path.startswith("/"), f"tmpfs sem caminho absoluto em {n}: {mount!r}"
worker=set(services["campaign-worker"].get("networks",{}))
assert worker == {"data","wa-campaign-broker","wa-worker-gateway"}, worker
assert "wa-lab" not in worker and "wa-api" not in worker
assert "wa-worker-gateway" not in services["campaign-scheduler"].get("networks",{})
for n in ("data","wa-campaign-broker","wa-worker-gateway"):
    assert c["networks"][n].get("internal") is True, n
gateway=set(services["wa-gw"].get("networks",{}))
assert {"wa-api","wa-lab","wa-worker-gateway"} <= gateway, gateway
assert c["networks"]["wa-worker-gateway"].get("internal") is True
env=services["campaign-worker"]["environment"]
assert env["KOINON_EVOLUTION_CAMPAIGNS_ENABLED"] == "true"
assert env["WHATSAPP_OUTBOUND_ENABLED"] == "true"
assert env["CELERY_BROKER_URL"].split("@")[1].startswith("campaign-broker:")
assert env["CELERY_RESULT_BACKEND"].split("@")[0].startswith("redis://campaign-results:")
assert env["KOINON_EVOLUTION_BASE_URL"] == "http://wa-gw:9100"
web=services["web"].get("environment",{})
assert web.get("KOINON_WHATSAPP_CENTER_UI_ENABLED") == "true"
assert web.get("KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED") == "true"
assert web.get("KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED") == "false"
print("PASS: flags efetivas, broker/backend exclusivos, redes internas, sem portas publicadas")
PY
    then die "policy runtime violada."; fi
    rm -f -- "$rendered"
    trap - EXIT
    ;;
  on)
    validate_env
    reuse_compatible_backend_image
    [ -n "$(HML_WA_LAB=1 dc ps -q --status running wa-gw 2>/dev/null)" ] || die "execute wa-lab.sh on primeiro."
    "$BASH" "$0" check
    for image in "koinon-hml/backend:$HML_VERSION"; do
      "${DOCKER[@]}" image inspect "$image" >/dev/null 2>&1 || die "imagem aprovada ausente: $image (atualize a homologação antes de ligar campanhas)."
    done
    # Apply the opt-in UI/draft flags to the existing web container without rebuilding
    # or restarting its API dependency. The ordinary HML stack remains draft-disabled.
    dcc up -d --no-build --no-deps --wait --wait-timeout 180 web
    dcc up -d --no-build --wait --wait-timeout 180 campaign-broker campaign-results wa-gw campaign-worker campaign-scheduler
    worker_ready=0
    for _ in $(seq 1 8); do
      if worker_probe="$(dcc exec -T campaign-worker celery -A app.celery_app.celery inspect ping --timeout=10 2>/dev/null)" \
        && grep -qi pong <<< "$worker_probe"; then worker_ready=1; break; fi
      sleep 2
    done
    [ "$worker_ready" -eq 1 ] || die "worker iniciou, mas não confirmou recepção pelo broker de campanhas."
    ok "worker confirmou comunicação pelo broker de campanhas"
    dcc exec -T campaign-worker python -c "from app.config import Settings; s=Settings.from_environment(); assert s.evolution_campaigns_enabled and s.whatsapp_outbound_enabled and s.evolution_enabled and s.evolution_commercial_enabled and not s.wa_mock_enabled and not s.wa_simulation_enabled; print('PASS flags efetivas do worker')"
    dcc exec -T campaign-worker python -c "from app.celery_app import beat_schedule; assert 'whatsapp-evolution-campaign-dispatch' in beat_schedule and beat_schedule['whatsapp-evolution-campaign-dispatch']['options']['queue']=='whatsapp_evolution'; print('PASS scheduler agenda fila whatsapp_evolution')"
    [ "$(dc exec -T web printenv KOINON_WHATSAPP_CENTER_UI_ENABLED | tr -d '\r')" = true ] || die "Central indisponível na imagem web ativa."
    [ "$(dc exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED | tr -d '\r')" = true ] || die "Rascunhos desativados na imagem web ativa."
    [ "$(dc exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED | tr -d '\r')" = false ] || die "homologação não pode autorizar disparos pela UI."
    ok "worker e scheduler Evolution ativos; campanhas continuam limitadas a outbox autorizada."
    ;;
  off)
    dcc stop campaign-scheduler campaign-worker 2>/dev/null || true
    dcc rm -f campaign-scheduler campaign-worker campaign-broker campaign-results 2>/dev/null || true
    HML_WA_LAB=1 dc up -d --no-build --no-deps --wait --wait-timeout 180 wa-gw
    [ "$(dc exec -T web printenv KOINON_WHATSAPP_CENTER_UI_ENABLED | tr -d '\r')" = true ] || die "Central deixou de estar visível após desligar o runtime."
    [ "$(dc exec -T web printenv KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED | tr -d '\r')" = true ] || die "Rascunhos deixaram de estar disponíveis após desligar o runtime."
    ok "campanhas desativadas; api voltou às flags do WA-LAB e rede exclusiva pode ser removida ao desligar WA-LAB."
    ;;
  *) die "uso: wa-campaigns.sh status | check | on | off" ;;
esac
