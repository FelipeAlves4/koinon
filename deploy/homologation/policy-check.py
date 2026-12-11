#!/usr/bin/env python3
"""Verificador de política da homologação (koinon-hml). Não precisa de Docker nem de PyYAML.

Entrada: o Compose já em JSON, em arquivo ou no stdin.
  Na VPS (preflight):  docker compose ... config --format json | python3 policy-check.py -
  Localmente:          node -e "..js-yaml.." compose.yaml | python policy-check.py -   (ver tests no documento da fase 1)
Modo WA-LAB:  --wa-lab  valida o Compose renderizado COM o overlay compose.wa-lab.yaml (laboratório WhatsApp opcional); sem a flag, o overlay
              é REPROVADO (a política padrão continua Mock-only). --wa-caddy wa-lab/Caddyfile confere o portão (um webhook, sete operações).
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
WA_LAB = False   # True só com --wa-lab: aceita exatamente o overlay do laboratório e nada além dele
WA_EVOLUTION_KEYS = {"KOINON_EVOLUTION_ENABLED", "KOINON_EVOLUTION_BASE_URL", "KOINON_EVOLUTION_ORIGIN", "KOINON_EVOLUTION_API_KEY",
                     "KOINON_EVOLUTION_WEBHOOK_SECRET", "KOINON_EVOLUTION_WEBHOOK_URL"}
WA_GATEWAY = "wa-gw"
WA_WEBHOOK_PATH = "/api/v1/communication/whatsapp/evolution/webhook"
WA_BASE_URL = "http://wa-gw:9100"
WA_WEBHOOK_URL = "http://wa-gw:9000" + WA_WEBHOOK_PATH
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
        if name == WA_GATEWAY and not WA_LAB:
            fail(f"serviço {WA_GATEWAY}: só existe no perfil WA-LAB (overlay) e a política padrão não o aceita")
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
            if WA_LAB and name == "api" and key in WA_EVOLUTION_KEYS:
                continue            # as únicas variáveis Evolution do perfil WA-LAB, e só na api (conferidas em check_wa_lab)
            if FORBIDDEN_ENV_KEYS.match(key):
                fail(f"{where}: variável proibida na homologação: {key}")
        if name in ("web", "api"):
            if env.get("KOINON_ENV") != "test":
                fail(f"{where}: KOINON_ENV deve ser 'test'")
        if name == "api":
            provider = "evolution" if WA_LAB else "mock"
            expected = {"KOINON_WHATSAPP_CONNECTIONS_PROVIDER": provider, "KOINON_WHATSAPP_MOCK_ENABLED": "true"}
            for key, value in expected.items():
                if env.get(key) != value:
                    fail(f"{where}: {key} deve ser {value!r} ({'perfil WA-LAB: Evolution do laboratório' if WA_LAB else 'WhatsApp somente Mock'})")
            if not WA_LAB and env.get("KOINON_WHATSAPP_CONNECTIONS_PROVIDER") in ("evolution",):
                fail(f"{where}: provedor evolution é proibido")
        if name in ("web", "api") and "hml-supabase.internal" not in json.dumps(env) and "HML_SUPABASE_URL" not in json.dumps(env):
            fail(f"{where}: o Supabase deve ser o interno de homologação")
    for name, net in networks.items():
        net = net or {}
        if net.get("external"):
            fail(f"rede {name}: external não permitido (sem compartilhar redes)")
        # `docker compose config` já renderiza o nome final (koinon-hml_<rede>); qualquer outro nome fixo aponta para fora do projeto.
        if "name" in net and net["name"] != f"{PROJECT}_{name}":
            fail(f"rede {name}: 'name' fixo não permitido (o prefixo do projeto garante o isolamento)")
    for name in ("data", "core") + (("wa-api", "wa-lab") if WA_LAB else ()):
        if not (networks.get(name) or {}).get("internal"):
            fail(f"rede {name} deve ser internal: true")
    for name in networks:
        if name.startswith("wa-") and not WA_LAB:
            fail(f"rede {name}: só existe no perfil WA-LAB")
    for name, vol in volumes.items():
        vol = vol or {}
        if vol.get("external"):
            fail(f"volume {name}: external não permitido")
        if ("name" in vol and vol["name"] != f"{PROJECT}_{name}") or vol.get("driver_opts"):
            fail(f"volume {name}: 'name'/driver_opts não permitidos")
    ingress_users = [n for n, s in services.items() if "ingress" in (s.get("networks") or {})]
    if ingress_users != [ALLOWED_PUBLISHER]:
        fail(f"só {ALLOWED_PUBLISHER!r} pode estar na rede ingress; encontrado: {ingress_users}")
    for must in ("db", "auth", "rest", "edge", "web", "api") + ((WA_GATEWAY,) if WA_LAB else ()):
        if must not in services:
            fail(f"serviço obrigatório ausente: {must}")
    if WA_LAB:
        check_wa_lab(services, networks)


def members(services: dict, network: str) -> list[str]:
    return sorted(n for n, s in services.items() if network in (s.get("networks") or {}))


def check_wa_lab(services: dict, networks: dict) -> None:
    """Topologia do overlay: Evolution (externa, conectada em tempo de execução) <-> wa-gw <-> api, e nada mais."""
    if members(services, "wa-api") != sorted(["api", WA_GATEWAY]):
        fail(f"rede wa-api deve ter exatamente api e {WA_GATEWAY}; tem {members(services, 'wa-api')}")
    if members(services, "wa-lab") != [WA_GATEWAY]:
        fail(f"rede wa-lab deve ter SÓ {WA_GATEWAY} (a Evolution é conectada por wa-lab.sh); tem {members(services, 'wa-lab')}")
    gw = services.get(WA_GATEWAY) or {}
    if sorted(gw.get("networks") or {}) != ["wa-api", "wa-lab"]:
        fail(f"{WA_GATEWAY}: deve estar SÓ em wa-api e wa-lab (nunca core, data ou ingress); está em {sorted(gw.get('networks') or {})}")
    if gw.get("ports") or gw.get("cap_add") or gw.get("environment") or gw.get("depends_on"):
        fail(f"{WA_GATEWAY}: sem portas publicadas, cap_add, ambiente ou depends_on")
    if gw.get("read_only") is not True:
        fail(f"{WA_GATEWAY}: read_only deve ser true")
    if not str(gw.get("image", "")).startswith("caddy:"):
        fail(f"{WA_GATEWAY}: imagem deve ser a mesma do Caddy da borda (caddy:<tag>)")
    mounts = []
    for vol in gw.get("volumes") or []:
        source = str(vol.get("source", "")) if isinstance(vol, dict) else str(vol).split(":", 1)[0]
        ro = bool(vol.get("read_only")) if isinstance(vol, dict) else str(vol).endswith(":ro")
        mounts.append((source, ro))
    if len(mounts) != 1 or not mounts[0][0].endswith("wa-lab/Caddyfile") or not mounts[0][1]:
        fail(f"{WA_GATEWAY}: só pode montar wa-lab/Caddyfile somente leitura; montagens: {[m[0] for m in mounts]}")
    env = env_of(services.get("api") or {})
    if env.get("KOINON_EVOLUTION_ENABLED") != "true":
        fail("api: KOINON_EVOLUTION_ENABLED deve ser 'true' no perfil WA-LAB")
    if env.get("KOINON_EVOLUTION_BASE_URL") != WA_BASE_URL:
        fail(f"api: KOINON_EVOLUTION_BASE_URL deve ser {WA_BASE_URL} (a api só fala com o portão)")
    if env.get("KOINON_EVOLUTION_WEBHOOK_URL") != WA_WEBHOOK_URL:
        fail(f"api: KOINON_EVOLUTION_WEBHOOK_URL deve ser {WA_WEBHOOK_URL}")
    origin = env.get("KOINON_EVOLUTION_ORIGIN", "")
    if not re.fullmatch(r"https?://[A-Za-z0-9.\-]+(:[0-9]{1,5})?", origin):
        fail("api: KOINON_EVOLUTION_ORIGIN deve ser uma origem exata http(s)://host[:porta] (nunca '*', nunca vazia)")
    if len(env.get("KOINON_EVOLUTION_API_KEY", "")) < 16:
        fail("api: KOINON_EVOLUTION_API_KEY ausente ou curta (16+)")
    if len(env.get("KOINON_EVOLUTION_WEBHOOK_SECRET", "")) < 32:
        fail("api: KOINON_EVOLUTION_WEBHOOK_SECRET ausente ou curto (32+)")
    if env.get("KOINON_EVOLUTION_API_KEY") == env.get("KOINON_EVOLUTION_WEBHOOK_SECRET"):
        fail("api: chave da API e segredo do webhook devem ser diferentes")
    for key in ("KOINON_WHATSAPP_PROVIDER",):
        if key in env:
            fail(f"api: {key} não é permitido")
    for name, svc in services.items():
        if name != "api" and any(k.startswith("KOINON_EVOLUTION_") for k in env_of(svc)):
            fail(f"serviço {name}: variáveis Evolution só na api")


def check_caddy(path: str) -> None:
    """Portão: um método/caminho para o webhook, sete operações para a Evolution, o resto negado, sem registro de acesso."""
    text = open(path, encoding="utf-8").read()
    code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
    targets = set(re.findall(r"reverse_proxy\s+(\S+)", code))
    if targets != {"api:8000", "evolution-lab:8080"}:
        fail(f"{path}: reverse_proxy só para api:8000 e evolution-lab:8080; encontrado: {sorted(targets)}")
    for banned in ("file_server", "forward_proxy", "\n\tlog", "log {", "php_fastcgi", "{http.request.header", "redir "):
        if banned in code:
            fail(f"{path}: diretiva não permitida no portão: {banned.strip()!r}")
    if "admin off" not in code or "auto_https off" not in code:
        fail(f"{path}: precisa de 'admin off' e 'auto_https off'")
    inbound = code.split("(evolution)")[0]      # bloco :9000 (Evolution -> Salmo23)
    if not re.search(r"method POST\s+path " + re.escape(WA_WEBHOOK_PATH) + r"\s*\n", inbound):
        fail(f"{path}: o webhook deve ser POST exato em {WA_WEBHOOK_PATH}")
    sites = re.findall(r"^(\S+)\s*\{\s*$", code, flags=re.M)
    if sorted(s for s in sites if s.startswith(":") or s.startswith("http")) != [":9000", ":9100", "http://127.0.0.1:9001"]:
        fail(f"{path}: blocos de site esperados :9000, :9100 e http://127.0.0.1:9001; encontrado: {sites}")
    for needle in ('respond "not found" 404', 'respond "forbidden" 403', "max_size 1MB"):
        if needle not in code:
            fail(f"{path}: falta {needle!r}")
    allowed = ("/instance/create", "/instance/connectionState/*", "/instance/connect/*", "/instance/fetchInstances",
               "/instance/logout/*", "/message/sendText/*", "/webhook/set/*")
    paths = set(re.findall(r"^\s*path\s+(.+)$", code.split(":9100", 1)[-1], flags=re.M))
    flat = {p for line in paths for p in line.split()}
    if flat != set(allowed):
        fail(f"{path}: caminhos do lado Evolution devem ser exatamente {sorted(allowed)}; encontrado {sorted(flat)}")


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
    global WA_LAB
    source = None
    raws: list[str] = []
    env = None
    caddy = None
    args = list(argv)
    while args:
        arg = args.pop(0)
        if arg == "--raw":
            raws.append(args.pop(0))
        elif arg == "--wa-lab":
            WA_LAB = True
        elif arg == "--wa-caddy":
            caddy = args.pop(0)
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
    if caddy:
        check_caddy(caddy)
    if problems:
        print(f"POLÍTICA VIOLADA ({len(problems)}):")
        for item in problems:
            print(f" - {item}")
        return 1
    print("Política da homologação cumprida.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
