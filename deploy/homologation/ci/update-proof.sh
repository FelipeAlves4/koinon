#!/usr/bin/env bash
# SOMENTE CI (homologation-validation.yml, job "update"): prova, num runner descartável, a ATUALIZAÇÃO INCREMENTAL da
# homologação de um commit base (o instalado) para o commit alvo, com os scripts REAIS (up.sh, backup.sh, restore-check.sh, restore.sh).
# Este arquivo é copiado para fora do checkout (o checkout muda de commit durante a prova) e roda como o operador.
# Fases: base-install | markers | update | verify-update | rollback-proof
set -Eeuo pipefail
umask 077
APP=/opt/koinon-hml/app
# shellcheck source=/dev/null
source "$APP/deploy/homologation/lib.sh"
[ "${GITHUB_ACTIONS:-}" = "true" ] || die "este script só roda no GitHub Actions (runner descartável)."
EVID="${HML_EVIDENCE_DIR:?}"; BASE="${HML_UPDATE_BASE:?}"; TARGET="${HML_UPDATE_TARGET:?}"; ACCESS="${HML_CI_ACCESS:-direct}"
mkdir -p "$EVID"
phase="${1:?fase}"
guard_identity
BASE_FULL="$(git -C "$HML_REPO" rev-parse "$BASE^{commit}")"; TARGET_FULL="$(git -C "$HML_REPO" rev-parse "$TARGET^{commit}")"
LABEL="pre-px06"

FAILED=0
check() { local desc="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$desc"; echo "PASS $desc" >> "$EVID/checks.log"
  else printf '%sFALHA%s %s\n' "$c_red" "$c_off" "$desc" >&2; echo "FAIL $desc" >> "$EVID/checks.log"; FAILED=1; fi; }
finish() { [ "$FAILED" -eq 0 ] || die "fase $phase: há verificações reprovadas."; ok "fase $phase concluída"; }
psql_db() { set_version; dc exec -T db psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql_true() { [ "$(psql_db -qAt -c "$1" 2>/dev/null | tr -d '[:space:]')" = "t" ]; }
docker() { if [ "${DOCKER[0]}" = "sudo" ]; then sudo docker "$@"; else command docker "$@"; fi; }
checkout_ref() {  # troca o checkout como um operador faria na VPS (git checkout --detach), sem tocar em dados
  git -C "$HML_REPO" checkout -q --detach "$1"
  [ "$(git -C "$HML_REPO" rev-parse HEAD)" = "$2" ] || die "checkout não está em $1"
  # No caminho direto o workspace do Actions tem umask 022; reproduz o checkout com umask 077 nos arquivos montados.
  if [ "$ACCESS" = "direct" ]; then bind_mount_files | while read -r rel _; do chmod 600 "$HML_DIR/$rel"; done; fi
}
# O up.sh registra de novo o emissor de identidade (upsert), o que ACRESCENTA uma linha de auditoria própria: é esperado.
# A tabela sai da comparação exata e ganha uma verificação à parte (só pode crescer).
AUDIT_T="koinon_private.identity_issuer_audit"
fp_same() { diff -q <(grep -v "^$AUDIT_T|" "$1") <(grep -v "^$AUDIT_T|" "$2"); }
audit_not_shrunk() { [ "$(awk -F'|' -v t="$AUDIT_T" '$1==t {print $2}' "$2")" -ge "$(awk -F'|' -v t="$AUDIT_T" '$1==t {print $2}' "$1")" ]; }
volume_ids() { docker volume ls --filter "label=com.docker.compose.project=$HML_PROJECT" -q | sort | while read -r v; do echo "$v $(docker volume inspect -f '{{.CreatedAt}}' "$v")"; done; }
others() { docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -v '^koinon-hml/' | sort; }

case "$phase" in
base-install)
  checkout_ref "$BASE_FULL" "$BASE_FULL"
  echo 1 > "$EVID/update-mode"   # sinaliza ao stage.sh que há dados de uso: suítes que exigem seed intocado ficam para o job validate
  { echo "# instalação base (cold start) no commit ${BASE_FULL:0:12}"; echo "acesso Docker: $ACCESS"; } | tee "$EVID/update-proof.txt"
  set +e; bash "$HML_DIR/up.sh" 2>&1 | tee "$EVID/update-base-up.log"; st="${PIPESTATUS[0]}"; set -e
  for k in HML_DB_PASSWORD HML_JWT_SECRET HML_ANON_KEY HML_SERVICE_KEY HML_E2E_PASSWORD HML_CENTER_DB_PASSWORD HML_MEMORY_SECRET HML_TELEMETRY_SECRET HML_IDEMPOTENCY_SECRET; do v="$(envval "$k")"; [ -z "$v" ] || echo "::add-mask::$v"; done
  [ "$st" -eq 0 ] || die "up.sh do commit base falhou"
  keys="$(psql_db -qAt -c "select count(*) from hml_ops.state")"; echo "estado após instalação base: $keys chaves em hml_ops.state" | tee -a "$EVID/update-proof.txt"
  ;;

markers)
  A=11111111-1111-4111-8111-111111111111; CENTRO=31111111-1111-4111-8111-111111111111
  ISS="$(envval HML_SUPABASE_URL)/auth/v1"
  psql_db -q <<SQL
create table if not exists hml_ops.update_sentinel(id text primary key, note text);
insert into hml_ops.update_sentinel values ('base', 'criado antes da atualização para a PX 06') on conflict do nothing;
insert into public.people (id, organization_id, congregation_id, name, status, phone) values
  ('e4000000-0000-4000-8000-000000000001', '$A', '$CENTRO', 'Pessoa Marcador Atualização', 'membro', '+5511961119999'),
  ('e4000000-0000-4000-8000-000000000002', '$A', '$CENTRO', 'Sem Telefone Marcador', 'visitante', null)
on conflict do nothing;
insert into public.communication_preferences (organization_id, person_id, channel, purpose, allowed, recorded_at)
select '$A', p, 'whatsapp', purpose, true, now()
from (values ('e4000000-0000-4000-8000-000000000001'::uuid), ('e4000000-0000-4000-8000-000000000002'::uuid)) v(p),
     (values ('acolhimento'), ('eventos'), ('comunicados')) u(purpose)
on conflict do nothing;
select id as ma from auth.users where email = 'manager-alpha@koinon.invalid' \gset
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'ma', 'role', 'authenticated', 'aud', 'authenticated', 'iss', '$ISS')::text, true);
set local role authenticated;
select public.save_communication_template(null, '$A', 'Modelo Marcador Atualização', 'boas-vindas', 'Olá, {primeiro_nome}! Bem-vindo à {igreja}.', true) as tpl \gset
select public.save_flow_automation(null, '$A', 'Automação Marcador Atualização', 'novo_visitante', 'visitante', :'tpl', 'acolhimento', 0, null, null, false);
commit;
SQL
  check "marcadores criados (pessoas, consentimentos, modelo e automação)" sql_true "select (select count(*) from public.people where id::text like 'e4000000-%') = 2 and exists(select 1 from public.communication_automations where name = 'Automação Marcador Atualização')"
  volume_ids > "$EVID/volumes-before.txt"; others > "$EVID/other-images-before.txt"
  sha256sum "$HML_ENV" "$HML_CONFIG_DIR/contas-de-teste.txt" | awk '{print $1}' > "$EVID/secrets-before.sha"
  psql_db -qAt -c "select key || ' ' || at from hml_ops.state order by at, key" > "$EVID/state-before.txt"
  git -C "$HML_REPO" diff --name-only --diff-filter=A "$BASE_FULL" "$TARGET_FULL" -- supabase/migrations | xargs -n1 basename | sed 's/^/migration:/' | sort > "$EVID/pending-expected.txt"
  echo "migrations pendentes esperadas:"; cat "$EVID/pending-expected.txt"
  [ -s "$EVID/pending-expected.txt" ] || die "nenhuma migration pendente entre base e alvo: prova sem sentido"
  finish
  ;;

update)
  checkout_ref "$TARGET_FULL" "$TARGET_FULL"
  echo "# atualização para ${TARGET_FULL:0:12}" | tee -a "$EVID/update-proof.txt"
  log "== backup antes de qualquer mudança"
  bash "$HML_DIR/backup.sh" "$LABEL"
  log "== prova de restauração do backup (banco temporário)"
  bash "$HML_DIR/restore-check.sh" "$LABEL" | tee "$EVID/restore-check.txt"
  log "== down.sh (sem --purge): para e remove só contêineres e redes; os volumes com os dados ficam. O preflight exige a pilha parada para construir."
  echo "$HML_PROJECT" | bash "$HML_DIR/down.sh" 2>&1 | tee "$EVID/update-down.log"
  log "== up.sh REAL do commit alvo (constrói só api e web, aplica só migrations pendentes, não repete seed)"
  set +e; bash "$HML_DIR/up.sh" 2>&1 | tee "$EVID/update-target-up.log"; st="${PIPESTATUS[0]}"; set -e
  [ "$st" -eq 0 ] || die "up.sh do commit alvo falhou"
  ;;

verify-update)
  UP="$EVID/update-target-up.log"; CLEAN="$(sed -E 's/\x1b\[[0-9;]*m//g' "$UP")"
  # 1. Apenas as migrations pendentes foram aplicadas; nada de seed nem de segredos novos.
  printf '%s\n' "$CLEAN" | sed -n 's/^aplicando //p' | sed 's/^/migration:/' | sort > "$EVID/applied-now.txt"
  check "só as migrations pendentes foram aplicadas" diff -q "$EVID/pending-expected.txt" "$EVID/applied-now.txt"
  check "o seed não foi repetido" bash -c "! printf '%s' \"\$1\" | grep -qE 'contas sintéticas e dados básicos|rotina sintética da igreja'" _ "$CLEAN"
  check "os segredos não foram regerados (init.sh não rodou)" bash -c "! printf '%s' \"\$1\" | grep -q 'segredos gerados'" _ "$CLEAN"
  check "os dois preflights passaram na atualização" bash -c "printf '%s' \"\$1\" | grep -q 'Preflight (build) aprovado' && printf '%s' \"\$1\" | grep -q 'Preflight (run) aprovado'" _ "$CLEAN"
  # 2. Credenciais, estado e volumes preservados.
  sha256sum "$HML_ENV" "$HML_CONFIG_DIR/contas-de-teste.txt" | awk '{print $1}' > "$EVID/secrets-after.sha"
  check "hml.env e contas de teste idênticos (credenciais preservadas)" diff -q "$EVID/secrets-before.sha" "$EVID/secrets-after.sha"
  volume_ids > "$EVID/volumes-after.txt"
  check "mesmos volumes, com a mesma data de criação (nada recriado)" diff -q "$EVID/volumes-before.txt" "$EVID/volumes-after.txt"
  others > "$EVID/other-images-after.txt"
  check "nenhuma outra imagem foi baixada ou reconstruída (só api e web)" diff -q "$EVID/other-images-before.txt" "$EVID/other-images-after.txt"
  docker image inspect "koinon-hml/backend:${BASE_FULL:0:12}" "koinon-hml/frontend:${BASE_FULL:0:12}" >/dev/null 2>&1 && ok "imagens da versão base continuam disponíveis (reversão possível)" || { FAILED=1; echo "FAIL imagens base" >> "$EVID/checks.log"; }
  docker image inspect "koinon-hml/backend:${TARGET_FULL:0:12}" "koinon-hml/frontend:${TARGET_FULL:0:12}" >/dev/null 2>&1 && ok "imagens novas construídas (api e web)" || { FAILED=1; echo "FAIL imagens novas" >> "$EVID/checks.log"; }
  psql_db -qAt -c "select key || ' ' || at from hml_ops.state order by at, key" > "$EVID/state-after.txt"
  check "todas as chaves de estado anteriores continuam com o mesmo registro (inclui seed:base e seed:church)" bash -c "grep -vxFf '$EVID/state-after.txt' '$EVID/state-before.txt' | wc -l | grep -qx 0"
  # 3. Dados: impressão digital idêntica à tirada no backup (antes da atualização).
  psql_db -qAt -f - < "$HML_DIR/fingerprint.sql" > "$EVID/fingerprint.after"
  check "dados idênticos depois da atualização (pessoas, contas, consentimentos, Mock, histórico, auditoria, automações)" fp_same "$HML_ROOT/backups/$LABEL/fingerprint.before" "$EVID/fingerprint.after"
  check "auditoria do emissor só acrescentou registros (re-registro do emissor pelo up.sh)" audit_not_shrunk "$HML_ROOT/backups/$LABEL/fingerprint.before" "$EVID/fingerprint.after"
  diff <(grep -v "^$AUDIT_T|" "$HML_ROOT/backups/$LABEL/fingerprint.before") <(grep -v "^$AUDIT_T|" "$EVID/fingerprint.after") | head -n 10 || true
  echo "tabelas comparadas: $(wc -l < "$EVID/fingerprint.after")" | tee -a "$EVID/update-proof.txt"
  echo "linhas em tabelas do WhatsApp (Mock/histórico): $(awk -F'|' '$1 ~ /^koinon_whatsapp\./ {s+=$2} END {print s+0}' "$EVID/fingerprint.after")" | tee -a "$EVID/update-proof.txt"
  check "marcador de atualização preservado" sql_true "select exists(select 1 from hml_ops.update_sentinel where id = 'base')"
  check "automação marcador preservada e sem remoção aplicada" sql_true "select exists(select 1 from public.communication_automations where name = 'Automação Marcador Atualização' and archived_at is null and removal_kind is null)"
  check "pessoa marcador continua elegível só onde há telefone e consentimento (regra de elegibilidade intacta)" sql_true "select koinon_whatsapp.ineligibility('11111111-1111-4111-8111-111111111111','e4000000-0000-4000-8000-000000000001','acolhimento','canal') is null and koinon_whatsapp.ineligibility('11111111-1111-4111-8111-111111111111','e4000000-0000-4000-8000-000000000002','acolhimento','canal') is not null"
  check "funções da PX 06 presentes" sql_true "select to_regprocedure('public.person_contact_readiness(uuid,uuid)') is not null and to_regprocedure('public.remove_flow_automation(uuid,uuid)') is not null and to_regprocedure('public.assign_organization_membership_by_email(uuid,text,text,boolean)') is not null and to_regprocedure('public.connect_archive_conversation(uuid,uuid)') is not null"
  # 4. Permissões do backup (segredos: só o operador).
  [ "$(stat -c %a "$HML_ROOT/backups")" = 700 ] && [ "$(stat -c %a "$HML_ROOT/backups/$LABEL")" = 700 ] && [ "$(stat -c %a "$HML_ROOT/backups/$LABEL/operator-state.tar")" = 600 ] && ok "backup só legível pelo operador (700/600)" || { FAILED=1; echo "FAIL permissões do backup" >> "$EVID/checks.log"; }
  [ "$(stat -c %a "$HML_ENV")" = 600 ] && ok "hml.env continua 600" || { FAILED=1; echo "FAIL hml.env" >> "$EVID/checks.log"; }
  bash "$HML_DIR/status.sh" --smoke > "$EVID/status-smoke-update.txt" 2>&1 && ok "status.sh --smoke aprovado depois da atualização" || { FAILED=1; echo "FAIL smoke" >> "$EVID/checks.log"; tail -n 20 "$EVID/status-smoke-update.txt" >&2; }
  [ -z "$(git -C "$HML_REPO" status --porcelain)" ] && ok "árvore git limpa" || { FAILED=1; echo "FAIL árvore suja" >> "$EVID/checks.log"; }
  cp "$HML_ROOT/backups/$LABEL/manifest.txt" "$EVID/backup-manifest.txt"
  finish
  ;;

rollback-proof)
  log "== reversão: restore.sh do backup $LABEL e volta ao commit base (imagens antigas, sem build)"
  set +e; echo "$HML_PROJECT" | bash "$HML_DIR/restore.sh" "$LABEL" 2>&1 | tee "$EVID/rollback-restore.log"; st="${PIPESTATUS[1]}"; set -e
  [ "$st" -eq 0 ] || die "restore.sh falhou"
  checkout_ref "$BASE_FULL" "$BASE_FULL"
  set +e; bash "$HML_DIR/up.sh" --no-build 2>&1 | tee "$EVID/rollback-up.log"; st="${PIPESTATUS[0]}"; set -e
  [ "$st" -eq 0 ] || die "up.sh --no-build do commit base falhou depois da restauração"
  # o checkout voltou ao commit base (sem fingerprint.sql): usa a cópia guardada no backup
  psql_db -qAt -f - < "$HML_ROOT/backups/$LABEL/fingerprint.sql" > "$EVID/fingerprint.rollback"
  check "depois da reversão os dados são idênticos aos de antes da atualização" fp_same "$HML_ROOT/backups/$LABEL/fingerprint.before" "$EVID/fingerprint.rollback"
  psql_db -qAt -c "select key || ' ' || at from hml_ops.state order by at, key" > "$EVID/state-rollback.txt"
  check "estado de migrations voltou ao anterior (as 3 migrations da PX 06 deixam de constar)" diff -q "$EVID/state-before.txt" "$EVID/state-rollback.txt"
  check "a função da PX 06 não existe mais no banco revertido" sql_true "select to_regprocedure('public.person_contact_readiness(uuid,uuid)') is null"
  check "banco anterior preservado para análise" sql_true "select count(*) = 1 from pg_database where datname like 'postgres_before_restore_%'"
  bash "$HML_DIR/status.sh" --smoke > "$EVID/status-smoke-rollback.txt" 2>&1 && ok "status.sh --smoke aprovado depois da reversão" || { FAILED=1; echo "FAIL smoke rollback" >> "$EVID/checks.log"; }
  finish
  ;;
*) die "fase desconhecida: $phase" ;;
esac
