#!/usr/bin/env python3
"""Verificação ESTÁTICA do relé SMTP da homologação (smtp.sh relay on + smtp/nginx.conf). Não precisa de Docker.
Garante: sem root, rootfs somente leitura, sem capabilities/privilégio/porta publicada, tmpfs do usuário 101 (0700) em todo caminho em que o
nginx escreve, destino único smtp.resend.com:587 sem terminar TLS e sem desligar validação. Uso: python3 smtp-relay-check.py"""
import pathlib, re, sys
here = pathlib.Path(__file__).parent
conf = (here / "smtp" / "nginx.conf").read_text(encoding="utf-8")
sh = (here / "smtp.sh").read_text(encoding="utf-8")
tls = (here / "smtp-tls-check.mjs").read_text(encoding="utf-8")
problems = []
def need(cond, msg):
    if not cond: problems.append(msg)

m = re.search(r"docker_ run -d --name \"\$RELAY\".*?nginx:1\.27\.5-alpine[^\n]*", sh, re.S)
need(m is not None, "smtp.sh: comando 'docker run' do relé não encontrado")
run = (m.group(0) if m else "").replace("\\\n", " ")
for flag in ("--read-only", "--cap-drop ALL", "--security-opt no-new-privileges:true", "--user 101:101", "--restart no"):
    need(flag in run, f"smtp.sh: falta {flag}")
for bad in ("--cap-add", "--privileged", "--publish", " -p ", "--user 0", "--user root", "--network host", "--network=host", "--read-only=false"):
    need(bad not in run, f"smtp.sh (docker run): proibido {bad!r}")
need(re.search(r"--pid(?!s-limit)", run) is None, "smtp.sh (docker run): proibido --pid")
for bad in ("docker.sock", "chmod 777", "chmod -R 777"):
    need(bad not in sh, f"smtp.sh: proibido {bad!r}")
tm = dict(re.findall(r"--tmpfs (/[^:\s]+):(\S+)", run))
for path in ("/tmp", "/var/cache/nginx"):
    opts = tm.get(path, "")
    need(all(k in opts for k in ("rw", "noexec", "nosuid", "uid=101", "gid=101", "mode=0700")), f"smtp.sh: tmpfs {path} precisa de rw,noexec,nosuid,uid=101,gid=101,mode=0700 (tem {opts!r})")
need(set(tm) == {"/tmp", "/var/cache/nginx"}, f"smtp.sh: tmpfs inesperados {sorted(tm)}")
mounts = re.findall(r"-v \"([^\"]+)\"", run)
need(len(mounts) == 2 and all(x.endswith(":ro") for x in mounts), "smtp.sh: só 2 montagens, ambas :ro")
need("install -m 0644" in sh and "install -d -m 0755" in sh, "smtp.sh: os arquivos montados precisam de modo explícito (0644/0755)")

# 'daemon off;' em UM só lugar (nginx.conf): repetir em -g é diretiva duplicada e o nginx não inicia
need(len(re.findall(r"^daemon off;", conf, re.M)) == 1, "nginx.conf: 'daemon off;' deve aparecer exatamente uma vez")
need("daemon" not in run and re.search(r"\s-g\s", run) is None, "smtp.sh (docker run): não passe -g/daemon: 'daemon off;' já está no nginx.conf")
need(re.search(r"--entrypoint nginx nginx:1\.27\.5-alpine -c /etc/nginx/nginx\.conf\b", run) is not None, "smtp.sh (docker run): entrypoint nginx com -c /etc/nginx/nginx.conf e sem outros argumentos")

# Ordem em 'relay on': provar que subiu limpo ANTES de ligar à rede interna, e limpar o contêiner se falhar
blk = re.search(r"^  on\)\n(.*?)^    ;;", sh, re.S | re.M)
need(blk is not None, "smtp.sh: bloco 'relay on' não encontrado")
b = blk.group(1) if blk else ""
i_run, i_up, i_log, i_conn = (b.find(x) for x in ('docker_ run -d --name "$RELAY"', 'relay_up || relay_abort', "grep -E '\\[(emerg|alert|crit)\\]'", "docker_ network connect"))
need(min(i_run, i_up, i_log, i_conn) >= 0, "smtp.sh: 'relay on' precisa de run, checagem de estado, checagem de log e network connect")
need(0 <= i_run < i_up < i_log < i_conn, "smtp.sh: 'network connect' só pode vir DEPOIS do estado e do log do contêiner serem validados")
need("relay_abort()" in b and b.count('relay_abort "') >= 4, "smtp.sh: toda falha de 'relay on' deve passar por relay_abort")
need(re.search(r"relay_abort\(\) \{.*?docker_ rm -f \"\$RELAY\".*?\}", b, re.S) is not None, "smtp.sh: relay_abort deve remover o contêiner")
need(re.search(r"network connect[^\n]*\|\| relay_abort", b) is not None and re.search(r"docker_ run -d.*?\|\| relay_abort", b, re.S) is not None, "smtp.sh: run e network connect precisam de '|| relay_abort'")

# nginx.conf: caminhos de escrita
need(re.search(r"^pid /tmp/", conf, re.M), "nginx.conf: pid fora de /tmp")
temps = re.findall(r"^\s*(client_body|proxy|fastcgi|uwsgi|scgi)_temp_path\s+(\S+);", conf, re.M)
need({k for k, _ in temps} == {"client_body", "proxy", "fastcgi", "uwsgi", "scgi"}, f"nginx.conf: os 5 diretórios temporários precisam ser explícitos (tem {sorted(k for k, _ in temps)})")
need(all(v.startswith("/var/cache/nginx/") for _, v in temps), "nginx.conf: temporários fora de /var/cache/nginx")
need(re.search(r"^error_log stderr", conf, re.M), "nginx.conf: error_log deve ir para stderr")
need(not re.search(r"^\s*(user|error_log\s+/|access_log\s+/|lock_file)\b", conf, re.M), "nginx.conf: user/arquivo de log/lock_file não é permitido")
need(not re.search(r"^\s*access_log\s+(?!off)", conf, re.M), "nginx.conf: access_log só pode ser off")
# destino único, sem TLS no relé
need(re.findall(r"^\s*listen\s+(\d+);", conf, re.M) == ["587", "8081"], "nginx.conf: só as portas 587 e 8081")
need(re.search(r"map \$server_port \$smtp_upstream \{ default smtp\.resend\.com:587; \}", conf) is not None, "nginx.conf: destino precisa ser fixo em smtp.resend.com:587")
need("proxy_pass $smtp_upstream;" in conf and conf.count("proxy_pass") == 1, "nginx.conf: um único proxy_pass para o destino fixo")
need(not re.search(r"\bssl\w*\b", conf.replace("ssl_preread", "")) , "nginx.conf: o relé não pode terminar nem alterar TLS (nenhuma diretiva ssl)")
need(re.search(r"resolver 1\.1\.1\.1 9\.9\.9\.9", conf) is not None, "nginx.conf: resolvedor público fixo (evita o laço com o alias smtp.resend.com do Docker)")
for loc in re.findall(r"location\s+(=?\s*\S+)", conf):
    pass
need(conf.count("return 404") == 1, "nginx.conf: o http deve negar tudo fora dos dois modelos")
# nenhuma validação de TLS desligada em lugar nenhum
for f in (here / "smtp.sh", here / "smtp-tls-check.mjs", here / "compose.yaml"):
    t = f.read_text(encoding="utf-8")
    need(not re.search(r"rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED|GOTRUE_SMTP_[A-Z_]*(INSECURE|SKIP|VERIFY)", t, re.I), f"{f.name}: validação TLS não pode ser desligada")
need("tls.connect({ socket: sock, servername: host }" in tls, "smtp-tls-check.mjs: deve usar tls.connect com a validação padrão e o nome do servidor")

if problems:
    print("RELÉ SMTP REPROVADO:"); [print(" -", p) for p in problems]; sys.exit(1)
print("Relé SMTP: política estática cumprida.")
