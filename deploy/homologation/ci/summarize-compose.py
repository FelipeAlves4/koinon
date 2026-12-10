#!/usr/bin/env python3
"""SOMENTE CI: resume o Compose renderizado (sem variáveis de ambiente, para não imprimir segredos). Uso: summarize-compose.py compose.json"""
import json
import sys

doc = json.load(open(sys.argv[1], encoding="utf-8"))
print(f"projeto: {doc.get('name')}")
print(f"redes: { {n: ('internal' if (v or {}).get('internal') else 'com rota externa') for n, v in (doc.get('networks') or {}).items()} }")
print(f"volumes: {sorted((doc.get('volumes') or {}).keys())}")
for name, svc in (doc.get("services") or {}).items():
    limits = (((svc.get("deploy") or {}).get("resources") or {}).get("limits")) or {}
    ports = [f"{p.get('host_ip')}:{p.get('published')}->{p.get('target')}" if isinstance(p, dict) else str(p) for p in svc.get("ports") or []]
    mounts = [str(v.get("source") if isinstance(v, dict) else v).split(":")[0] for v in svc.get("volumes") or []]
    print(f"\n[{name}] imagem={svc.get('image')} restart={svc.get('restart')} read_only={svc.get('read_only', False)} "
          f"cap_drop={svc.get('cap_drop')} cap_add={svc.get('cap_add')} security_opt={svc.get('security_opt')}")
    print(f"    limites={limits} redes={list((svc.get('networks') or {}).keys())} portas={ports or 'nenhuma'} perfis={svc.get('profiles')}")
    print(f"    montagens={[m.replace('/opt/koinon-hml/app', '<repo>') for m in mounts]}")
