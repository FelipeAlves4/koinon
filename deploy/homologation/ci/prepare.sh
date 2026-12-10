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
# direct: o usuário do runner fala com o Docker diretamente.
# sudo  : como na VPS. Operador "hmlop" FORA do grupo docker, Docker só por sudo (env_reset ativo), checkout REAL dentro de
#         /opt/koinon-hml (modo 700), não um link para o workspace.
ACCESS="${HML_CI_ACCESS:-direct}"
case "$ACCESS" in direct|sudo) ;; *) echo "HML_CI_ACCESS inválido: $ACCESS" >&2; exit 1 ;; esac
OP="$(id -un)"; [ "$ACCESS" = "sudo" ] && OP=hmlop

mkdir -p "$TMP/edge" "$EVID"
if [ "$ACCESS" = "sudo" ]; then
  sudo useradd --create-home --shell /bin/bash "$OP"
  echo "$OP ALL=(root) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/hmlop >/dev/null
  sudo chmod 440 /etc/sudoers.d/hmlop; sudo visudo -cf /etc/sudoers.d/hmlop
  sudo install -d -o "$OP" -g "$OP" -m 700 "$ROOT" "$ROOT/config" "$ROOT/state"
  # O /opt do runner tem ACL padrão (default:other::rwx) que anula o umask dos arquivos criados embaixo; a VPS não tem.
  sudo setfacl -b "$ROOT" "$ROOT/config" "$ROOT/state"
  # Checkout REAL feito pelo operador com umask 077, como na VPS (git clone do mesmo commit; sem rsync, sem modos herdados).
  sha="$(git -C "$WS" rev-parse HEAD)"
  sudo rm -rf /var/tmp/hml-src.git; sudo cp -a "$WS/.git" /var/tmp/hml-src.git; sudo chown -R "$OP:$OP" /var/tmp/hml-src.git
  # Ambiente limpo (env -i) e sem a configuração de sistema do runner: na imagem do Actions o git global/sistema altera
  # modos de arquivos (core.sharedRepository), o que mascararia o umask. Na VPS o usuário koinon não tem nada disso.
  echo "config de permissões do git no runner (ignorada no clone): $(git config --show-origin --get-all core.sharedRepository 2>/dev/null | tr '\t\n' '  ' || true)"
  sudo -u "$OP" env -i PATH=/usr/bin:/bin HOME="/home/$OP" GIT_CONFIG_NOSYSTEM=1 bash -c 'cd / && umask 077 && git -c core.sharedRepository=false clone -q --no-hardlinks file:///var/tmp/hml-src.git "$1" && git -C "$1" -c advice.detachedHead=false checkout -q --detach "$2"' _ "$ROOT/app" "$sha"
  sudo rm -rf /var/tmp/hml-src.git
  chmod 777 "$TMP" "$TMP/edge" "$EVID"
  # Provas do caminho sudo (falham o job se o ambiente não reproduzir a VPS):
  {
    echo "# caminho Docker por sudo (como a VPS)"
    echo "grupos de $OP: $(id -nG "$OP")"
    if id -nG "$OP" | tr ' ' '\n' | grep -qx docker; then echo "ERRO: $OP está no grupo docker"; exit 1; fi
    if sudo -u "$OP" docker info >/dev/null 2>&1; then echo "ERRO: $OP fala com o Docker sem sudo"; exit 1; fi
    echo "$OP sem acesso direto ao daemon: ok"
    leaked="$(sudo -u "$OP" env HML_VERSION=sonda HML_PROBE=sonda sudo env | grep -cE '^HML_(VERSION|PROBE)=' || true)"
    [ "$leaked" = "0" ] || { echo "ERRO: o sudo NÃO filtra o ambiente (env_reset inativo)"; exit 1; }
    echo "sudo descarta HML_VERSION/HML_PROBE do ambiente (env_reset ativo): ok"
    sudo -l -U "$OP" | grep -iE 'env_reset|NOPASSWD' | sed 's/^ *//'
    echo "checkout: git clone com umask 077 por $OP @ $(cd / && sudo -u "$OP" env -i PATH=/usr/bin:/bin HOME="/home/$OP" git -C "$ROOT/app" rev-parse --short=12 HEAD)"
  } | tee "$EVID/sudo-path.txt"
else
  sudo install -d -o "$OP" -g "$(id -gn)" -m 700 "$ROOT" "$ROOT/config" "$ROOT/state"
  sudo setfacl -b "$ROOT" "$ROOT/config" "$ROOT/state"   # sem a ACL padrão herdada do /opt do runner (a VPS não tem)
  ln -sfn "$WS" "$ROOT/app"
  # O workspace do Actions vem com umask 022. Reproduz o efeito de um checkout com umask 077 nos arquivos que importam:
  # os montados nos contêineres (o git não registra a mudança; a árvore continua limpa).
  sed -nE 's#^[[:space:]]*-[[:space:]]+\./([^:[:space:]]+):[^:[:space:]]+(:[a-z,]+)?[[:space:]]*$#\1#p' "$WS/deploy/homologation/compose.yaml" \
    | while read -r rel; do chmod 600 "$WS/deploy/homologation/$rel"; done
fi
# Prova de que o checkout reproduz a VPS: os arquivos montados começam ilegíveis para outros usuários (600).
{
  echo "# arquivos montados nos contêineres, ANTES do up.sh (checkout com umask 077)"
  sed -nE 's#^[[:space:]]*-[[:space:]]+\./([^:[:space:]]+):[^:[:space:]]+(:[a-z,]+)?[[:space:]]*$#\1#p' "$WS/deploy/homologation/compose.yaml" \
    | while read -r rel; do
        m="$(sudo stat -c '%a %U' "$ROOT/app/deploy/homologation/$rel")"; echo "$m $rel"
        [ "${m%% *}" = "600" ] || { echo "ERRO: $rel não reproduz o umask 077 ($m)"; sudo getfacl -p "$ROOT" "$ROOT/app" 2>&1 | head -20; exit 1; }
      done
} | tee "$EVID/umask077.txt"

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
sudo install -m 600 -o "$OP" -g "$(id -gn "$OP")" "$src" "$dest"
setvar() { sudo sed -i -E "s|^$1=.*$|$1=$2|" "$dest"; sudo grep -q "^$1=$2\$" "$dest" || { echo "falha ao definir $1" >&2; exit 1; }; }
setvar HML_EDGE_PORT "$EDGE_PORT"
setvar HML_APP_ORIGIN "https://$ORIGIN_HOST:$ORIGIN_PORT"
setvar HML_PROD_CONTAINERS ""
setvar HML_PROD_HEALTH_URLS ""            # não existe produção neste runner: nada a conferir
# Limites do HOST: o runner (4 vCPU / 16 GB) não é a VPS. Só os limites de host mudam; nenhum limite de contêiner nem política muda.
setvar HML_MAX_LOAD1 "16.0"
setvar HML_MIN_DISK_GB "8"
sudo chmod 600 "$dest"
echo "hml.env criado (somente campos do operador) em $dest, modo $(sudo stat -c '%a %U' "$dest"), acesso Docker: $ACCESS"

# --- fatos do host (evidência de consumo) -----------------------------------------------------------------
{
  echo "# Runner"; echo "nproc: $(nproc)"; free -m; df -h /; echo; uname -srm
  echo; docker version --format 'docker {{.Server.Version}}'; docker compose version; echo; ip -brief addr | sed -E 's/ +/ /g'
} | tee "$EVID/host-before.txt"
