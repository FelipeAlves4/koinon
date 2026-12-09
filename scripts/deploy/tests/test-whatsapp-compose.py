"""Checks the merged production + WhatsApp configuration (JSON from stdin)."""
import json
import sys

config = json.load(sys.stdin)
services = config["services"]


def networks(name: str) -> set[str]:
    return set(services[name]["networks"])


assert networks("worker") == {"services"}, "the general worker must stay isolated"
assert networks("worker-whatsapp") == {"services", "whatsapp_egress"}
for name in ("api", "worker", "worker-whatsapp", "redis", "rabbitmq"):
    assert not services[name].get("ports"), f"{name} must not publish ports"
for name in ("services", "frontend_api"):
    assert config["networks"][name]["internal"] is True
print("WhatsApp compose topology ok")
