# Funções de backup do hml.env usadas por smtp.sh (sem dependência de Docker, para poderem ser testadas isoladamente).
# A data de modificação do backup TEM de ser o momento em que ele foi criado (não a do hml.env de origem): é nela que a proteção
# "backup com menos de 60 min" de 'configure' se apoia.

# backup_create <origem> <pasta>: cria <pasta>/hml.env.<UTC> com mtime = agora, modo 600, confere o conteúdo e grava o .sha256. Imprime o caminho.
backup_create() {
  local src="$1" dir="$2" out base
  mkdir -p "$dir"; chmod 700 "$dir"
  out="$dir/hml.env.$(date -u +%Y%m%dT%H%M%SZ)"
  [ ! -e "$out" ] || { echo "backup já existe: $out" >&2; return 1; }
  cp "$src" "$out"            # SEM -p: preservar o mtime do original faria um backup novo parecer antigo
  chmod 600 "$out"; touch "$out"
  cmp -s "$src" "$out" || { rm -f "$out"; echo "o backup não confere byte a byte com o original (removido)" >&2; return 1; }
  base="$(basename "$out")"
  ( cd "$dir" && sha256sum "$base" > "$base.sha256" && sha256sum -c "$base.sha256" >/dev/null ) || { rm -f "$out" "$out.sha256"; echo "checksum do backup falhou (removido)" >&2; return 1; }
  case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) [ "$(stat -c '%a' "$out")" = "600" ] || { echo "o backup ficou com modo diferente de 600" >&2; return 1; } ;; esac   # NTFS (Git Bash no Windows) não tem modos POSIX
  printf '%s\n' "$out"
}

# backup_latest <pasta>: o backup mais recente pelo NOME (carimbo UTC), não pelo mtime.
backup_latest() { ls -1 "$1"/hml.env.2* 2>/dev/null | grep -v '\.sha256$' | sort | tail -n 1 || true; }

# backup_fresh_ok <arquivo>: existe, tem menos de 60 min (mtime) E o checksum confere.
backup_fresh_ok() {
  local f="$1"
  [ -n "$f" ] && [ -f "$f" ] || return 1
  [ -n "$(find "$f" -mmin -60 2>/dev/null)" ] || return 1
  ( cd "$(dirname "$f")" && sha256sum -c "$(basename "$f").sha256" >/dev/null 2>&1 )
}
