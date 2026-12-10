#!/usr/bin/env python3
"""Autoteste do verificador: cada mutação perigosa do Compose DEVE ser reprovada, e o original DEVE passar.
Uso: python policy-selftest.py compose.json   (compose.json = compose.yaml convertido para JSON)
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
original = verdict(base)
print("original:", "PASSA" if not original else f"REPROVADO {original}")
bad += bool(original)
for name, fn in cases.items():
    found = verdict(mutate(fn))
    status = "reprovada (ok)" if found else "NÃO DETECTADA"
    bad += not found
    print(f"{status:16} {name}")
print(f"\n{len(cases)} mutações; {bad} falha(s) do verificador.")
sys.exit(1 if bad else 0)
