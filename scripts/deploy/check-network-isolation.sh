#!/usr/bin/env bash
set -euo pipefail
source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/common.sh"
container_id() {
  local id
  id="$(compose ps -q "$1")"
  [[ -n "$id" ]] || { echo "Service is not running: $1" >&2; exit 1; }
  printf '%s' "$id"
}
networks_for() {
  docker_cli inspect --format '{{range $name, $value := .NetworkSettings.Networks}}{{$name}} {{end}}' "$(container_id "$1")"
}
assert_networks() {
  local service="$1" expected="$2" actual
  actual="$(networks_for "$service")"
  for network in $expected; do
    [[ " $actual " == *" $network "* ]] || { echo "Expected network is missing for $service." >&2; exit 1; }
  done
  for network in koinon_ingress koinon_frontend_api koinon_services koinon_egress koinon_whatsapp_egress; do
    if [[ " $actual " == *" $network "* && " $expected " != *" $network "* ]]; then
      echo "Unexpected network membership detected for $service." >&2
      exit 1
    fi
  done
}
assert_networks caddy koinon_ingress
assert_networks frontend 'koinon_ingress koinon_frontend_api koinon_egress'
assert_networks api 'koinon_frontend_api koinon_services koinon_egress'
assert_networks worker koinon_services
assert_networks redis koinon_services
assert_networks rabbitmq koinon_services
private=(api worker redis rabbitmq)
if whatsapp_dispatch; then
  assert_networks worker-whatsapp 'koinon_services koinon_whatsapp_egress'
  private+=(worker-whatsapp)
fi
for service in "${private[@]}"; do
  ports="$(docker_cli inspect --format '{{json .NetworkSettings.Ports}}' "$(container_id "$service")")"
  python3 -c 'import json,sys; ports=json.loads(sys.argv[1]); sys.exit(1 if any(bindings for bindings in ports.values() if bindings) else 0)' "$ports" \
    || { echo "A private service has a published host port: $service" >&2; exit 1; }
done
caddy_ports="$(docker_cli inspect --format '{{json .HostConfig.PortBindings}}' "$(container_id caddy)")"
bind_ip="$(grep '^CADDY_BIND_IP=' "$CONFIG_DIR/production.env" | tail -n1 | cut -d= -f2-)"
python3 -c 'import json,sys; ports=json.loads(sys.argv[1]); expected=sys.argv[2]; keys={"80/tcp","443/tcp"}; sys.exit(0 if set(ports)==keys and all(len(ports[k])==1 and ports[k][0]["HostIp"]==expected for k in keys) else 1)' "$caddy_ports" "$bind_ip" \
  || { echo "Caddy host ports or bind address do not match the configured allowlist." >&2; exit 1; }
echo "Network segmentation is valid; only Caddy publishes 80/443 and private services have no host ports."
