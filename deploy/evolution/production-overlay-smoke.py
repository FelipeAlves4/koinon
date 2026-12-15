"""Render and assert the production Evolution egress topology without starting services."""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    env = os.environ.copy()
    env.update({
        "EVOLUTION_API_KEY": "validation-only",
        "EVOLUTION_SERVER_URL": "http://evolution-gateway:9100",
        "EVOLUTION_ALLOWED_ORIGIN": "https://salmo23.tech",
        "EVOLUTION_DATABASE_URL": "postgresql://validation:validation@postgres:5432/evolution",
        "EVOLUTION_POSTGRES_PASSWORD": "validation-only",
    })
    completed = subprocess.run(
        [
            "docker", "compose", "-p", "salmo23-evolution-prod-validation",
            "-f", "deploy/evolution/compose.yaml",
            "-f", "deploy/evolution/compose.production.yaml",
            "-f", "deploy/evolution/compose.production-egress.yaml",
            "config", "--format", "json",
        ],
        cwd=ROOT,
        env=env,
        capture_output=True,
        check=True,
        text=True,
    )
    config = json.loads(completed.stdout)
    services = config["services"]
    assert {"evolution", "postgres", "redis", "wa-egress-proxy"} <= services.keys()
    assert all(not service.get("ports") for service in services.values())

    evolution = services["evolution"]
    assert set(evolution["networks"]) == {
        "evolution_private", "evolution_proxy", "evolution_provider"
    }
    assert "evolution_egress" not in evolution["networks"]
    assert evolution["environment"]["PROXY_HOST"] == "evolution-egress-proxy"
    assert evolution["environment"]["PROXY_PORT"] == "3128"
    assert set(services["postgres"]["networks"]) == {"evolution_private"}
    assert set(services["redis"]["networks"]) == {"evolution_private"}
    assert set(services["wa-egress-proxy"]["networks"]) == {
        "evolution_proxy", "evolution_egress"
    }
    assert services["wa-egress-proxy"]["image"].endswith(
        "sha256:0f742e6877a7f1dfd8cd0d1af4911fda2f917fe89f7efde733b30c2b8a7ee8dd"
    )
    print("PASS production Evolution proxy-only network; private data services; no published ports")

    with tempfile.TemporaryDirectory(prefix="salmo23-evolution-compose-") as config_dir:
        config = Path(config_dir)
        (config / "api.env").write_text(
            "SUPABASE_URL=https://supabase.invalid\n"
            "SUPABASE_PUBLISHABLE_KEY=synthetic\n"
            "SUPABASE_JWT_ISSUER=https://supabase.invalid/auth/v1\n",
            encoding="utf-8",
        )
        for name in ("frontend.env", "worker.env", "evolution-connection-api.env"):
            (config / name).write_text("SYNTHETIC_CI=true\n", encoding="utf-8")
        env = os.environ.copy()
        env.update({
            "KOINON_CONFIG_DIR": config_dir,
            "KOINON_VERSION": "synthetic",
            "NEXT_PUBLIC_SUPABASE_URL": "https://supabase.invalid",
            "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "synthetic",
            "KOINON_CORS_ALLOWED_ORIGINS": "https://salmo23.tech",
            "REDIS_PASSWORD": "synthetic",
            "RABBITMQ_DEFAULT_USER": "synthetic",
            "RABBITMQ_DEFAULT_PASS": "synthetic",
            "RABBITMQ_DEFAULT_VHOST": "synthetic",
        })
        completed = subprocess.run(
            [
                "docker", "compose", "-p", "koinon-validation",
                "-f", "docker-compose.production.yml",
                "-f", "deploy/production/docker-compose.evolution-connection.example.yml",
                "config", "--format", "json",
            ],
            cwd=ROOT,
            env=env,
            capture_output=True,
            check=True,
            text=True,
        )
        application = json.loads(completed.stdout)["services"]
        api_networks = set(application["api"]["networks"])
        gateway_networks = set(application["evolution-gateway"]["networks"])
        assert "evolution-gateway" in api_networks
        assert "evolution-provider" not in api_networks
        assert gateway_networks == {"evolution-gateway", "evolution-provider"}
        assert not application["evolution-gateway"].get("ports")
        api_flags = application["api"]["environment"]
        assert api_flags["KOINON_EVOLUTION_CAMPAIGNS_ENABLED"] == "false"
        assert api_flags["WHATSAPP_OUTBOUND_ENABLED"] == "false"
        assert api_flags["KOINON_EVOLUTION_SINGLE_SEND_ENABLED"] == "false"
        print("PASS production API reaches Evolution only through the private restricted gateway")


if __name__ == "__main__":
    main()
