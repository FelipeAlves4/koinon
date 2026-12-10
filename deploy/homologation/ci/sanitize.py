#!/usr/bin/env python3
"""SOMENTE CI: sanitiza a pasta de evidências e reprova se sobrar qualquer segredo.
Substitui (1) todo valor HML_* secreto de hml.env e (2) qualquer texto com formato de JWT; depois varre de novo e sai 1 se achar.
Uso: sanitize.py <hml.env> <pasta>"""
import pathlib
import re
import sys

env_path, folder = sys.argv[1], pathlib.Path(sys.argv[2])
secret_keys = re.compile(r"^HML_(DB_PASSWORD|CENTER_DB_PASSWORD|JWT_SECRET|JWT_KEYS|JWKS|ANON_KEY|SERVICE_KEY|MEMORY_SECRET|TELEMETRY_SECRET|IDEMPOTENCY_SECRET|E2E_PASSWORD)$")
values = []
for line in open(env_path, encoding="utf-8"):
    key, _, value = line.rstrip("\n").partition("=")
    value = value.strip("'")
    if secret_keys.match(key) and len(value) >= 8:
        values.append(value)
        # pedaços de segredos JSON (chave privada "d", "k") também não podem aparecer
        for part in re.findall(r'"(?:d|k|x|y)":"([^"]{20,})"', value):
            values.append(part)
jwt = re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*")
changed = leftovers = 0
for path in folder.rglob("*"):
    if not path.is_file():
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue
    new = text
    for value in values:
        new = new.replace(value, "[REDACTED]")
    new = jwt.sub("[REDACTED-JWT]", new)
    if new != text:
        path.write_text(new, encoding="utf-8")
        changed += 1
for path in folder.rglob("*"):
    if path.is_file():
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        if any(v in text for v in values) or jwt.search(text):
            print(f"SEGREDO RESTANTE em {path}")
            leftovers += 1
print(f"sanitização: {changed} arquivo(s) alterado(s), {leftovers} com sobra")
sys.exit(1 if leftovers else 0)
