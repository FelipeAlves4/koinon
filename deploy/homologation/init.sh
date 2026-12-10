#!/usr/bin/env bash
# Gera os segredos DESCARTÁVEIS da homologação dentro de $HML_ROOT/config/hml.env (modo 600). Nunca sobrescreve valores existentes.
# Pré-requisitos (o operador faz uma vez, fase 2): diretórios $HML_ROOT/{config,state} com dono koinon e modo 700,
#   hml.env copiado de env/hml.env.example com HML_EDGE_PORT e HML_APP_ORIGIN preenchidos, e a imagem koinon-hml/backend:<versão> construída
#   (up.sh já cuida da ordem). Roda gen-secrets.py DENTRO da imagem do backend, sem rede e sem montar nada.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
guard_identity
set_version
[ -d "$HML_CONFIG_DIR" ] && [ -w "$HML_CONFIG_DIR" ] || die "crie antes: sudo install -d -o $(id -un) -g $(id -gn) -m 700 $HML_ROOT $HML_CONFIG_DIR $HML_STATE_DIR"
[ -f "$HML_ENV" ] || die "falta $HML_ENV (copie env/hml.env.example com modo 600 e preencha HML_EDGE_PORT e HML_APP_ORIGIN)"
[ "$(stat -c '%a' "$HML_ENV")" = "600" ] || die "hml.env deve ter modo 600"
"${DOCKER[@]}" image inspect "koinon-hml/backend:$HML_VERSION" >/dev/null 2>&1 || die "construa antes a imagem koinon-hml/backend:$HML_VERSION (up.sh faz isso)"

generated="$("${DOCKER[@]}" run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true -i \
  "koinon-hml/backend:$HML_VERSION" python - < "$HML_DIR/gen-secrets.py")"
[ -n "$generated" ] || die "gen-secrets.py não produziu saída"

tmp="$(mktemp "$HML_CONFIG_DIR/.hml.env.XXXXXX")"; cp "$HML_ENV" "$tmp"
changed=0
while IFS= read -r line; do
  key="${line%%=*}"; value="${line#*=}"
  [[ "$key" =~ ^HML_[A-Z0-9_]+$ ]] || die "saída inesperada do gerador"
  current="$(grep -E "^$key=" "$tmp" | tail -n 1 || true)"
  if [ -z "$current" ]; then printf '%s=%s\n' "$key" "$value" >> "$tmp"; changed=$((changed + 1))
  elif [ "${current#*=}" = "" ]; then
    V="$value" awk -v k="$key" 'BEGIN{FS=OFS="="} $1==k && $2=="" && !done {print k "=" ENVIRON["V"]; done=1; next} {print}' "$tmp" > "$tmp.new" && mv "$tmp.new" "$tmp"
    changed=$((changed + 1))
  fi
done <<< "$generated"
chmod 600 "$tmp"; mv "$tmp" "$HML_ENV"
unset generated

# Arquivo legível pelo Felipe (senha digitável); nunca vai para o Git nem é impresso aqui.
{
  echo "Contas SINTÉTICAS da homologação (koinon-hml). Não publique este arquivo."
  echo
  echo "Senha de todas as contas: $(envval HML_E2E_PASSWORD)"
  echo
  echo "Gestor da igreja Alfa (principal) : manager-alpha@koinon.invalid"
  echo "Colaborador da Alfa (restrito)    : colleague-alpha@koinon.invalid"
  echo "Gestor da igreja Beta             : manager-beta@koinon.invalid"
  echo "Administrador da plataforma       : admin@koinon.invalid"
} > "$HML_CONFIG_DIR/contas-de-teste.txt"
chmod 600 "$HML_CONFIG_DIR/contas-de-teste.txt"
ok "segredos gerados/preservados em $HML_ENV ($changed campo(s) novo(s)); contas em $HML_CONFIG_DIR/contas-de-teste.txt"
