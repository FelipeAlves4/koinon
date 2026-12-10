#!/usr/bin/env python3
"""Verificador de política da homologação (koinon-hml). Não precisa de Docker nem de PyYAML.

Entrada: o Compose já em JSON, em arquivo ou no stdin.
  Na VPS (preflight):  docker compose ... config --format json | python3 policy-check.py -
  Localmente:          node -e "..js-yaml.." compose.yaml | python policy-check.py -   (ver tests no documento da fase 1)
Opcional: --raw compose.yaml  confere as referências ${VAR} do texto (só HML_*) e caminhos de produção.
          --env hml.env.example confere que o modelo de env só tem HML_* e nada de produção.
Código de saída 0 = política cumprida; 1 = violação (lista impressa).
"""
import json
import re
import sys

PROJECT = "koinon-hml"
ALLOWED_PUBLISHER = "edge"
FORBIDDEN_SERVICES = {"redis", "rabbitmq", "rabbit", "worker", "celery", "beat", "evolution", "evolution-api"}
FORBIDDEN_ENV_KEYS = re.compile(
    r"^(REDIS_URL|CELERY_.*|RABBITMQ_.*|KOINON_EVOLUTION_.*|KOINON_FIREBASE_ADMIN_ENABLED|GEMINI_API_KEY|KOINON_GEMINI_.*|"
    r"KOINON_WHATSAPP_PROVIDER|WHATSAPP_.*|META_.*|SERVICE_ROLE.*|SUPABASE_SERVICE_ROLE.*|NEXT_PUBLIC_FIREBASE_.*|FIREBASE_.*)$")
NO_CAP_DROP_EXEMPT = {"db"}              # a imagem do Postgres do Supabase precisa de capacidades de inicialização
PROD_TEXT = re.compile(r"/opt/koinon/|koinon/frontend|koinon/backend|koinon_(egress|ingress|services|frontend_api)|"
                       r"supabase\.co|supabase\.com|firebaseapp|googleapis|graph\.facebook|salmo23-(wa|auth|evo)-lab|"
                       r"koinon-isolated-e2e|/var/run/docker\.sock")
problems: list[str] = []


def fail(message: str) -> None:
    problems.append(message)


def env_of(service: dict) -> dict:
    env = service.get("environment") or {}
    if isinstance(env, list):
        env = dict(item.split("=", 1) if "=" in item else (item, "") for item in env)
    return {str(k): ("" if v is None else str(v)) for k, v in env.items()}


def check_compose(doc: dict) -> None:
    if doc.get("name") != PROJECT:
        fail(f"name deve ser {PROJECT!r}, está {doc.get('name')!r}")
    services = doc.get("services") or {}
    networks = doc.get("networks") or {}
    volumes = doc.get("volumes") or {}
    for name in services:
        if name.lower() in FORBIDDEN_SERVICES:
            fail(f"serviço proibido na homologação: {name}")
    for name, svc in services.items():
        where = f"serviço {name}"
        for key in ("container_name", "network_mode", "privileged", "pid", "ipc", "env_file", "devices", "extra_hosts"):
            if key in svc:
                fail(f"{where}: '{key}' não é permitido (nomes automáticos do projeto; configuração só em environment)")
        if svc.get("restart", "no") != "no":
            fail(f"{where}: restart deve ser 'no' (ciclo de vida explícito)")
        limits = (((svc.get("deploy") or {}).get("resources") or {}).get("limits")) or {}
        for key in ("cpus", "memory", "pids"):
            if not limits.get(key):
                fail(f"{where}: limite de {key} ausente")
        image = str(svc.get("image", ""))
        if not image or image.endswith(":latest") or ":" not in image.rsplit("/", 1)[-1]:
            fail(f"{where}: imagem sem tag fixa ({image!r})")
        if "build" in svc and not image.startswith("koinon-hml/"):
            fail(f"{where}: imagem construída deve se chamar koinon-hml/... ({image!r})")
        if name not in NO_CAP_DROP_EXEMPT and "ALL" not in [str(c).upper() for c in (svc.get("cap_drop") or [])]:
            fail(f"{where}: cap_drop ALL ausente")
        if name != "edge" and svc.get("cap_add"):
            fail(f"{where}: cap_add não permitido")
        if "no-new-privileges:true" not in [str(s) for s in (svc.get("security_opt") or [])] and name not in NO_CAP_DROP_EXEMPT:
            fail(f"{where}: no-new-privileges ausente")
        for net in (svc.get("networks") or {}):
            if net not in networks:
                fail(f"{where}: rede {net!r} não declarada neste projeto")
        for vol in svc.get("volumes") or []:
            if isinstance(vol, dict):
                source, vtype = str(vol.get("source", "")), vol.get("type")
            else:
                source, vtype = str(vol).split(":", 1)[0], None
            if "docker.sock" in source or source in ("/", "/var", "/opt", "/home", "/etc"):
                fail(f"{where}: montagem proibida {source!r}")
            if source.startswith("/opt/koinon/") or source.startswith("/home/"):
                fail(f"{where}: montagem de caminho de produção/usuário {source!r}")
            is_bind = vtype == "bind" or source.startswith(("./", "../", "/"))
            if is_bind and not (source.startswith(("./", "../")) or "/koinon-hml/" in source or "deploy/homologation" in source):
                fail(f"{where}: bind fora do diretório de homologação: {source!r}")
            if not is_bind and source and source not in volumes:
                fail(f"{where}: volume {source!r} não declarado neste projeto")
        publishes = svc.get("ports") or []
        if publishes and name != ALLOWED_PUBLISHER:
            fail(f"{where}: só '{ALLOWED_PUBLISHER}' pode publicar porta")
        for port in publishes:
            if isinstance(port, dict):
                host_ip = str(port.get("host_ip", ""))
                published = str(port.get("published", ""))
            else:
                parts = str(port).split(":")
                host_ip = parts[0] if len(parts) == 3 else ""
                published = parts[1] if len(parts) == 3 else (parts[0] if len(parts) == 2 else "")
            if not (host_ip in ("127.0.0.1", "${HML_BIND_ADDR}")):
                fail(f"{where}: porta publicada fora do loopback (host_ip={host_ip!r})")
            if not published:
                fail(f"{where}: porta publicada sem porta de host explícita")
        env = env_of(svc)
        for key in env:
            if FORBIDDEN_ENV_KEYS.match(key):
                fail(f"{where}: variável proibida na homologação: {key}")
        if name in ("web", "api"):
            if env.get("KOINON_ENV") != "test":
                fail(f"{where}: KOINON_ENV deve ser 'test'")
        if name == "api":
            expected = {"KOINON_WHATSAPP_CONNECTIONS_PROVIDER": "mock", "KOINON_WHATSAPP_MOCK_ENABLED": "true"}
            for key, value in expected.items():
                if env.get(key) != value:
                    fail(f"{where}: {key} deve ser {value!r} (WhatsApp somente Mock)")
            if env.get("KOINON_WHATSAPP_CONNECTIONS_PROVIDER") in ("evolution",):
                fail(f"{where}: provedor evolution é proibido")
        if name in ("web", "api") and "hml-supabase.internal" not in json.dumps(env) and "HML_SUPABASE_URL" not in json.dumps(env):
            fail(f"{where}: o Supabase deve ser o interno de homologação")
    for name, net in networks.items():
        net = net or {}
        if net.get("external"):
            fail(f"rede {name}: external não permitido (sem compartilhar redes)")
        # O `config --format json` grava o nome gerado pelo Compose (<projeto>_<rede>); qualquer outro nome seria uma rede fixa/compartilhada.
        if "name" in net and net["name"] != f"{PROJECT}_{name}":
            fail(f"rede {name}: 'name' fixo não permitido (o prefixo do projeto garante o isolamento): {net['name']!r}")
    for name in ("data", "core"):
        if not (networks.get(name) or {}).get("internal"):
            fail(f"rede {name} deve ser internal: true")
    for name, vol in volumes.items():
        vol = vol or {}
        if vol.get("external"):
            fail(f"volume {name}: external não permitido")
        if ("name" in vol and vol["name"] != f"{PROJECT}_{name}") or vol.get("driver_opts"):
            fail(f"volume {name}: 'name'/driver_opts não permitidos")
    ingress_users = [n for n, s in services.items() if "ingress" in (s.get("networks") or {})]
    if ingress_users != [ALLOWED_PUBLISHER]:
        fail(f"só {ALLOWED_PUBLISHER!r} pode estar na rede ingress; encontrado: {ingress_users}")
    for must in ("db", "auth", "rest", "edge", "web", "api"):
        if must not in services:
            fail(f"serviço obrigatório ausente: {must}")


def check_raw(path: str) -> None:
    text = open(path, encoding="utf-8").read()
    for match in re.finditer(r"\$\{([A-Za-z_][A-Za-z0-9_]*)", text):
        if not match.group(1).startswith("HML_"):
            fail(f"{path}: variável de interpolação fora do prefixo HML_: {match.group(1)}")
    code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
    hit = PROD_TEXT.search(code)
    if hit:
        fail(f"{path}: referência a produção/outros labs: {hit.group(0)!r}")


def check_env(path: str) -> None:
    for number, line in enumerate(open(path, encoding="utf-8").read().splitlines(), 1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        key, _, value = stripped.partition("=")
        if not re.fullmatch(r"HML_[A-Z0-9_]+", key):
            fail(f"{path}:{number}: só variáveis HML_* são permitidas ({key!r})")
        if PROD_TEXT.search(value):
            fail(f"{path}:{number}: valor aponta para produção ({key})")
    for forbidden in ("HML_BIND_ADDR=0.0.0.0", "HML_SUPABASE_URL=http:"):
        if forbidden in open(path, encoding="utf-8").read():
            fail(f"{path}: {forbidden}")


def main(argv: list[str]) -> int:
    source = None
    raws: list[str] = []
    env = None
    args = list(argv)
    while args:
        arg = args.pop(0)
        if arg == "--raw":
            raws.append(args.pop(0))
        elif arg == "--env":
            env = args.pop(0)
        else:
            source = arg
    if source:
        data = sys.stdin.read() if source == "-" else open(source, encoding="utf-8").read()
        check_compose(json.loads(data))
    for raw in raws:   # cada --raw é conferido (antes só o último valia: preflight.sh passa dois)
        check_raw(raw)
    if env:
        check_env(env)
    if problems:
        print(f"POLÍTICA VIOLADA ({len(problems)}):")
        for item in problems:
            print(f" - {item}")
        return 1
    print("Política da homologação cumprida.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
