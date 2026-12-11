#!/usr/bin/env python3
"""Autoteste do verificador: cada mutação perigosa do Compose DEVE ser reprovada, e o original DEVE passar.
Uso: python policy-selftest.py compose.json [compose-wa-lab.json]   (JSON do Compose padrão; opcional: JSON renderizado COM o overlay WA-LAB)
"""
import copy
import importlib.util
import json
import pathlib
import sys

spec = importlib.util.spec_from_file_location("policy", pathlib.Path(__file__).with_name("policy-check.py"))
policy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(policy)
base = json.load(open(sys.argv[1], encoding="utf-8"))


def verdict(doc):
    policy.problems.clear()
    policy.check_compose(doc)
    return list(policy.problems)


def mutate(fn):
    doc = copy.deepcopy(base)
    fn(doc)
    return doc


cases = {
    "nome do projeto trocado": lambda d: d.__setitem__("name", "koinon"),
    "Redis adicionado": lambda d: d["services"].__setitem__("redis", copy.deepcopy(d["services"]["rest"])),
    "RabbitMQ adicionado": lambda d: d["services"].__setitem__("rabbitmq", copy.deepcopy(d["services"]["rest"])),
    "porta do banco publicada": lambda d: d["services"]["db"].__setitem__("ports", ["5432:5432"]),
    "borda publicada em 0.0.0.0": lambda d: d["services"]["edge"].__setitem__("ports", ["0.0.0.0:8443:8080"]),
    "borda sem endereço de bind": lambda d: d["services"]["edge"].__setitem__("ports", ["8443:8080"]),
    "limite de memória removido": lambda d: d["services"]["web"]["deploy"]["resources"]["limits"].pop("memory"),
    "limite de pids removido": lambda d: d["services"]["api"]["deploy"]["resources"]["limits"].pop("pids"),
    "rede externa": lambda d: d["networks"]["core"].__setitem__("external", True),
    "rede de dados não interna": lambda d: d["networks"]["data"].__setitem__("internal", False),
    "rede com nome fixo": lambda d: d["networks"]["core"].__setitem__("name", "koinon_services"),
    "volume externo": lambda d: d["volumes"]["db-data"].__setitem__("external", True),
    "volume com nome fixo": lambda d: d["volumes"]["db-data"].__setitem__("name", "koinon_redis-data"),
    "container_name": lambda d: d["services"]["web"].__setitem__("container_name", "koinon-frontend-1"),
    "env_file de produção": lambda d: d["services"]["api"].__setitem__("env_file", ["/opt/koinon/config/api.env"]),
    "socket do Docker": lambda d: d["services"]["tools"].__setitem__("volumes", ["/var/run/docker.sock:/var/run/docker.sock"]),
    "montagem de /opt/koinon/config": lambda d: d["services"]["api"].__setitem__("volumes", ["/opt/koinon/config:/cfg:ro"]),
    "rede do host": lambda d: d["services"]["api"].__setitem__("network_mode", "host"),
    "privileged": lambda d: d["services"]["web"].__setitem__("privileged", True),
    "KOINON_ENV de produção": lambda d: d["services"]["api"]["environment"].__setitem__("KOINON_ENV", "production"),
    "provedor evolution": lambda d: d["services"]["api"]["environment"].__setitem__("KOINON_WHATSAPP_CONNECTIONS_PROVIDER", "evolution"),
    "Evolution configurado": lambda d: d["services"]["api"]["environment"].__setitem__("KOINON_EVOLUTION_ENABLED", "true"),
    "Mock desligado": lambda d: d["services"]["api"]["environment"].__setitem__("KOINON_WHATSAPP_MOCK_ENABLED", "false"),
    "chave Gemini": lambda d: d["services"]["api"]["environment"].__setitem__("GEMINI_API_KEY", "x"),
    "REDIS_URL": lambda d: d["services"]["api"]["environment"].__setitem__("REDIS_URL", "redis://x"),
    "service_role no app": lambda d: d["services"]["web"]["environment"].__setitem__("SUPABASE_SERVICE_ROLE_KEY", "x"),
    "imagem latest": lambda d: d["services"]["edge"].__setitem__("image", "caddy:latest"),
    "imagem sem tag": lambda d: d["services"]["edge"].__setitem__("image", "caddy"),
    "imagem construída com nome de produção": lambda d: d["services"]["web"].__setitem__("image", "koinon/frontend:abc"),
    "cap_drop ausente": lambda d: d["services"]["web"].pop("cap_drop"),
    "restart always": lambda d: d["services"]["web"].__setitem__("restart", "always"),
    "web na rede ingress": lambda d: d["services"]["web"].__setitem__("networks", {"core": {}, "ingress": {}}),
}
bad = 0
total = len(cases)
original = verdict(base)
print("original:", "PASSA" if not original else f"REPROVADO {original}")
bad += bool(original)
for name, fn in cases.items():
    found = verdict(mutate(fn))
    status = "reprovada (ok)" if found else "NÃO DETECTADA"
    bad += not found
    print(f"{status:16} {name}")

# --- Perfil WA-LAB (opcional): segundo argumento = Compose renderizado COM o overlay ---------------------------------------------
if len(sys.argv) > 2:
    overlay = json.load(open(sys.argv[2], encoding="utf-8"))
    caddy_path = pathlib.Path(__file__).with_name("wa-lab") / "Caddyfile"

    def wa_verdict(doc):
        policy.WA_LAB = True
        try:
            return verdict(doc)
        finally:
            policy.WA_LAB = False

    def wa_mutate(fn):
        doc = copy.deepcopy(overlay)
        fn(doc)
        return doc

    def caddy_verdict(text):
        import tempfile, os
        handle, tmp = tempfile.mkstemp(suffix=".Caddyfile")
        os.write(handle, text.encode("utf-8")); os.close(handle)
        try:
            policy.problems.clear()
            policy.check_caddy(tmp)
            return list(policy.problems)
        finally:
            os.unlink(tmp)

    wa_original = wa_verdict(overlay)
    print("WA-LAB original:", "PASSA" if not wa_original else f"REPROVADO {wa_original}")
    bad += bool(wa_original)
    default_on_overlay = verdict(overlay)       # a política PADRÃO tem de recusar o overlay
    print("política padrão recusa o overlay:", "sim (ok)" if default_on_overlay else "NÃO RECUSOU")
    bad += not default_on_overlay
    total += 1
    api_env = lambda d: d["services"]["api"]["environment"]
    wa_cases = {
        "WA: api também na wa-lab (alcance direto da Evolution)": lambda d: d["services"]["api"]["networks"].__setitem__("wa-lab", {}),
        "WA: portão na rede core": lambda d: d["services"]["wa-gw"]["networks"].__setitem__("core", {}),
        "WA: portão na rede data": lambda d: d["services"]["wa-gw"]["networks"].__setitem__("data", {}),
        "WA: portão publica porta": lambda d: d["services"]["wa-gw"].__setitem__("ports", ["127.0.0.1:9000:9000"]),
        "WA: portão com cap_add": lambda d: d["services"]["wa-gw"].__setitem__("cap_add", ["NET_ADMIN"]),
        "WA: portão com ambiente": lambda d: d["services"]["wa-gw"].__setitem__("environment", {"X": "1"}),
        "WA: portão monta o socket do Docker": lambda d: d["services"]["wa-gw"].__setitem__("volumes", ["/var/run/docker.sock:/var/run/docker.sock"]),
        "WA: portão monta outro arquivo": lambda d: d["services"]["wa-gw"].__setitem__("volumes", ["./Caddyfile:/etc/caddy/Caddyfile:ro"]),
        "WA: portão sem somente-leitura": lambda d: d["services"]["wa-gw"].__setitem__("read_only", False),
        "WA: portão sem limite de memória": lambda d: d["services"]["wa-gw"]["deploy"]["resources"]["limits"].pop("memory"),
        "WA: wa-lab não interna": lambda d: d["networks"]["wa-lab"].__setitem__("internal", False),
        "WA: wa-api não interna": lambda d: d["networks"]["wa-api"].__setitem__("internal", False),
        "WA: rede wa-lab externa": lambda d: d["networks"]["wa-lab"].__setitem__("external", True),
        "WA: web na rede wa-api": lambda d: d["services"]["web"]["networks"].__setitem__("wa-api", {}),
        "WA: Evolution como serviço do projeto": lambda d: d["services"].__setitem__("evolution", copy.deepcopy(d["services"]["rest"])),
        "WA: variável Evolution no web": lambda d: d["services"]["web"]["environment"].__setitem__("KOINON_EVOLUTION_API_KEY", "x" * 40),
        "WA: base URL direta para a Evolution": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_BASE_URL", "http://evolution-lab:8080"),
        "WA: base URL fora do portão": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_BASE_URL", "https://api.exemplo.invalid"),
        "WA: webhook direto na api": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_WEBHOOK_URL", "http://api:8000/api/v1/communication/whatsapp/evolution/webhook"),
        "WA: origem curinga": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_ORIGIN", "*"),
        "WA: origem vazia": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_ORIGIN", ""),
        "WA: chave da API curta": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_API_KEY", "curta"),
        "WA: segredo de webhook curto": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_WEBHOOK_SECRET", "curto"),
        "WA: chave e segredo iguais": lambda d: api_env(d).__setitem__("KOINON_EVOLUTION_API_KEY", api_env(d)["KOINON_EVOLUTION_WEBHOOK_SECRET"]),
        "WA: provedor Mock no perfil": lambda d: api_env(d).__setitem__("KOINON_WHATSAPP_CONNECTIONS_PROVIDER", "mock"),
        "WA: variável Meta na api": lambda d: api_env(d).__setitem__("META_ACCESS_TOKEN", "x"),
        "WA: variável KOINON_WHATSAPP_PROVIDER": lambda d: api_env(d).__setitem__("KOINON_WHATSAPP_PROVIDER", "evolution"),
        "WA: portão ausente": lambda d: d["services"].pop("wa-gw"),
    }
    for name, fn in wa_cases.items():
        found = wa_verdict(wa_mutate(fn))
        status = "reprovada (ok)" if found else "NÃO DETECTADA"
        bad += not found
        print(f"{status:16} {name}")
    total += len(wa_cases)
    caddy = caddy_path.read_text(encoding="utf-8")
    print("WA-LAB Caddyfile original:", "PASSA" if not caddy_verdict(caddy) else f"REPROVADO {caddy_verdict(caddy)}")
    bad += bool(caddy_verdict(caddy))
    caddy_cases = {
        "Caddy: proxy para o banco": caddy.replace("reverse_proxy api:8000", "reverse_proxy db:5432", 1),
        "Caddy: proxy extra para a api inteira": caddy.replace('respond "not found" 404', "reverse_proxy api:8000", 1),
        "Caddy: instância removível": caddy.replace("path /instance/logout/*", "path /instance/logout/* /instance/delete/*", 1),
        "Caddy: administração ligada": caddy.replace("admin off", "admin localhost:2019", 1),
        "Caddy: registro de acesso": caddy.replace(":9000 {", ":9000 {\n\tlog {\n\t\toutput stderr\n\t}", 1),
        "Caddy: servidor de arquivos": caddy.replace('respond "forbidden" 403', "file_server", 1),
        "Caddy: webhook com GET": caddy.replace("method POST\n\t\tpath /api/v1", "method GET\n\t\tpath /api/v1", 1),
        "Caddy: webhook em outro caminho": caddy.replace("/evolution/webhook\n", "/evolution/webhook/*\n", 1),
        "Caddy: sem limite de corpo": caddy.replace("max_size 1MB", "max_size 1GB", 1),
    }
    for name, text in caddy_cases.items():
        found = caddy_verdict(text)
        status = "reprovada (ok)" if found else "NÃO DETECTADA"
        bad += not found
        print(f"{status:16} {name}")
    total += len(caddy_cases)
print(f"\n{total} mutações; {bad} falha(s) do verificador.")
sys.exit(1 if bad else 0)
