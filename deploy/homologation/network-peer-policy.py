#!/usr/bin/env python3
"""Allow only the isolated Evolution service to share the homologation WA-LAB network."""
from __future__ import annotations

import json
import re
import sys


NETWORKS = {
    "koinon-hml_wa-lab",
    "salmo23-evolution-hml_evolution_private",
    "salmo23-evolution-hml_evolution_proxy",
}


def approved_peer(network: str, name: str, containers: list[dict]) -> bool:
    if network != "koinon-hml_wa-lab" or name != "salmo23-evolution-hml-evolution-1":
        return False
    if len(containers) != 1:
        return False
    container = containers[0]
    labels = (container.get("Config") or {}).get("Labels") or {}
    if labels.get("com.docker.compose.project") != "salmo23-evolution-hml":
        return False
    if labels.get("com.docker.compose.service") != "evolution":
        return False
    if (container.get("State") or {}).get("Status") != "running":
        return False
    image = (container.get("Config") or {}).get("Image", "")
    if not re.fullmatch(r"docker\.io/evoapicloud/evolution-api@sha256:[0-9a-f]{64}", image):
        return False
    bindings = (container.get("HostConfig") or {}).get("PortBindings")
    if bindings:
        return False
    attached = set(((container.get("NetworkSettings") or {}).get("Networks") or {}).keys())
    return attached == NETWORKS


def main() -> int:
    try:
        network, name = sys.argv[1:3]
        containers = json.load(sys.stdin)
    except (IndexError, json.JSONDecodeError):
        return 2
    return 0 if approved_peer(network, name, containers) else 1


if __name__ == "__main__":
    raise SystemExit(main())
