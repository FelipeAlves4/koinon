from __future__ import annotations

import os
import subprocess
import sys
import tarfile
from pathlib import Path
from typing import BinaryIO

CONFIG = Path(os.environ.get("KOINON_CONFIG_DIR", "/opt/koinon/config"))
DOCKER_CLI = Path(__file__).with_name("docker-cli.sh")
VERSION = os.environ.get("KOINON_VERSION")
PRIVATE_KEYS = {
    "KOINON_WHATSAPP_CREDENTIAL_KEY",
    "KOINON_WHATSAPP_DATABASE_URL",
    "REDIS_PASSWORD",
    "KOINON_IDENTITY_BROKER_DATABASE_URL",
    "RABBITMQ_DEFAULT_PASS",
    "GEMINI_API_KEY",
    "KOINON_AI_MEMORY_SECRET",
    "KOINON_AI_TELEMETRY_SECRET",
    "WHATSAPP_WEBHOOK_VERIFY_TOKEN",
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_INGRESS_TOKEN",
    "WHATSAPP_PHONE_HASH_SECRET",
    "WHATSAPP_LINK_CODE_SECRET",
    "WHATSAPP_RECIPIENT_ENCRYPTION_KEY",
    "WHATSAPP_WORKER_TOKEN",
    "WHATSAPP_ACCESS_TOKEN",
}


def configured_secrets() -> list[bytes]:
    values: set[bytes] = set()
    for name in ("production.env", "frontend.env", "api.env", "worker.env", "whatsapp-worker.env"):
        if name == "whatsapp-worker.env" and not (CONFIG / name).is_file():
            continue
        for line in (CONFIG / name).read_text(encoding="utf-8").splitlines():
            if not line or line.lstrip().startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            if key in PRIVATE_KEYS and value.strip():
                secret = value.strip().strip('"\'').encode()
                if len(secret) >= 8:
                    values.add(secret)
    return sorted(values, key=len, reverse=True)


def scan_stream(stream: BinaryIO, secrets: list[bytes]) -> bool:
    overlap = max((len(secret) for secret in secrets), default=1) - 1
    previous = b""
    while chunk := stream.read(1024 * 1024):
        data = previous + chunk
        if any(secret in data for secret in secrets):
            return True
        previous = data[-overlap:] if overlap else b""
    return False


def check_image(image: str, secrets: list[bytes]) -> bool:
    inspected = subprocess.run(
        [str(DOCKER_CLI), "image", "inspect", image],
        stdout=subprocess.PIPE,
        check=True,
    )
    metadata = inspected.stdout
    if any(secret in metadata for secret in secrets):
        return True

    process = subprocess.Popen(
        [str(DOCKER_CLI), "image", "save", image], stdout=subprocess.PIPE
    )
    assert process.stdout is not None
    found = False
    with tarfile.open(fileobj=process.stdout, mode="r|*") as archive:
        for member in archive:
            file = archive.extractfile(member) if member.isfile() else None
            if file is None:
                continue
            if member.name.endswith("/layer.tar") or member.name == "layer.tar":
                if scan_stream(file, secrets):
                    found = True
            elif member.name.endswith(".json") and scan_stream(file, secrets):
                found = True
    process.stdout.close()
    result = process.wait()
    if result != 0:
        raise RuntimeError("docker image save failed")
    return found


def main() -> int:
    if not VERSION:
        print("KOINON_VERSION is not set.", file=sys.stderr)
        return 2
    secrets = configured_secrets()
    if not secrets:
        print("No configured private values found to scan.", file=sys.stderr)
        return 2
    images = (f"koinon/frontend:{VERSION}", f"koinon/backend:{VERSION}")
    for image in images:
        if check_image(image, secrets):
            print(f"Possible private value detected in image {image}.", file=sys.stderr)
            return 1
    print("Configured private values were not found in either image.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, subprocess.SubprocessError, tarfile.TarError, RuntimeError):
        print("Image secret scan could not complete.", file=sys.stderr)
        raise SystemExit(2)
