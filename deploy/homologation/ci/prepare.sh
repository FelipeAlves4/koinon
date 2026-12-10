#!/usr/bin/env bash
# SOMENTE CI (homologation-validation.yml): prepara o runner descartável para se parecer com a VPS da fase 2.
#  - /opt/koinon-hml/{config,state} (modo 700) e /opt/koinon-hml/app -> checkout (os scripts exigem esse caminho);
#  - CA descartável + certificado da "origem Tailscale" simulada, confiados pelo Chromium (NSS) e pelo Node (NODE_EXTRA_CA_CERTS no teste);
#  - nome da origem simulada no /etc/hosts do runner (descartável);
#  - hml.env só com os campos do OPERADOR (os segredos são gerados pelo init.sh real).
# Não toca em nada fora do runner. Nunca roda na VPS.
set -Eeuo pipefail
umask 077
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "ABORTADO: este script só roda no GitHub Actions (runner descartável)." >&2; exit 1; }
WS="${GITHUB_WORKSPACE:?}"
TMP="${HML_CI_TMP:?}"
EVID="${HML_EVIDENCE_DIR:?}"
ROOT=/opt/koinon-hml
ORIGIN_HOST="hml-ci.tailnet.test"
ORIGIN_PORT=8443
EDGE_PORT=18080

mkdir -p "$TMP/edge" "$EVID"
sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 700 "$ROOT" "$ROOT/config" "$ROOT/state"
ln -sfn "$WS" "$ROOT/app"

# --- origem HTTPS simulada -------------------------------------------------------------------------------
echo "127.0.0.1 $ORIGIN_HOST" | sudo tee -a /etc/hosts >/dev/null
cd "$TMP/edge"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj "/CN=koinon-hml-ci-sim-ca" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -keyout ca.key -out ca.pem 2>/dev/null
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj "/CN=$ORIGIN_HOST" -keyout srv.key -out srv.csr 2>/dev/null
printf 'subjectAltName=DNS:%s\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' "$ORIGIN_HOST" > ext.cnf
openssl x509 -req -in srv.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 -extfile ext.cnf -out srv.pem 2>/dev/null
openssl verify -CAfile ca.pem srv.pem

sudo apt-get install -y --no-install-recommends libnss3-tools >/dev/null
mkdir -p "$HOME/.pki/nssdb"
certutil -d "sql:$HOME/.pki/nssdb" -N --empty-password
certutil -d "sql:$HOME/.pki/nssdb" -A -t "C,," -n koinon-hml-ci-sim-ca -i ca.pem
certutil -d "sql:$HOME/.pki/nssdb" -L | tee "$EVID/nss-trust.txt"

# --- hml.env: somente campos do operador (o init.sh gera o resto) -------------------------------------------
cd "$WS"
src=deploy/homologation/env/hml.env.example
dest="$ROOT/config/hml.env"
cp "$src" "$dest"
setvar() { sed -i -E "s|^$1=.*$|$1=$2|" "$dest"; grep -q "^$1=$2\$" "$dest" || { echo "falha ao definir $1" >&2; exit 1; }; }
setvar HML_EDGE_PORT "$EDGE_PORT"
setvar HML_APP_ORIGIN "https://$ORIGIN_HOST:$ORIGIN_PORT"
setvar HML_PROD_CONTAINERS ""
setvar HML_PROD_HEALTH_URLS ""            # não existe produção neste runner: nada a conferir
# Limites do HOST: o runner (4 vCPU / 16 GB) não é a VPS. Só os limites de host mudam; nenhum limite de contêiner nem política muda.
setvar HML_MAX_LOAD1 "16.0"
setvar HML_MIN_DISK_GB "8"
chmod 600 "$dest"
echo "hml.env criado (somente campos do operador) em $dest, modo $(stat -c '%a' "$dest")"

# --- fatos do host (evidência de consumo) -----------------------------------------------------------------
{
  echo "# Runner"; echo "nproc: $(nproc)"; free -m; df -h /; echo; uname -srm
  echo; docker version --format 'docker {{.Server.Version}}'; docker compose version; echo; ip -brief addr | sed -E 's/ +/ /g'
} | tee "$EVID/host-before.txt"
