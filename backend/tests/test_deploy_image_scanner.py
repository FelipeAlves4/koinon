from __future__ import annotations

import importlib.util
import io
import tarfile
from pathlib import Path
from types import SimpleNamespace
from typing import Any

SCANNER_PATH = Path(__file__).resolve().parents[2] / "scripts/deploy/check-image-secrets.py"
SCANNER_SPEC = importlib.util.spec_from_file_location("check_image_secrets", SCANNER_PATH)
assert SCANNER_SPEC is not None and SCANNER_SPEC.loader is not None
SCANNER = importlib.util.module_from_spec(SCANNER_SPEC)
SCANNER_SPEC.loader.exec_module(SCANNER)


class FakeImageSaveProcess:
    def __init__(self, archive: bytes) -> None:
        self.stdout = io.BytesIO(archive)

    def wait(self) -> int:
        return 0


def test_image_scanner_executes_docker_cli_wrapper_directly(monkeypatch: Any) -> None:
    tar_bytes = io.BytesIO()
    with tarfile.open(fileobj=tar_bytes, mode="w"):
        pass

    invocations: list[list[str]] = []

    def fake_run(command: list[str], **_kwargs: Any) -> SimpleNamespace:
        invocations.append(command)
        return SimpleNamespace(stdout=b"[]")

    def fake_popen(command: list[str], **_kwargs: Any) -> FakeImageSaveProcess:
        invocations.append(command)
        return FakeImageSaveProcess(tar_bytes.getvalue())

    monkeypatch.setattr(SCANNER.subprocess, "run", fake_run)
    monkeypatch.setattr(SCANNER.subprocess, "Popen", fake_popen)

    assert SCANNER.check_image("koinon/backend:synthetic", [b"synthetic-private-value"]) is False
    assert invocations == [
        [str(SCANNER.DOCKER_CLI), "image", "inspect", "koinon/backend:synthetic"],
        [str(SCANNER.DOCKER_CLI), "image", "save", "koinon/backend:synthetic"],
    ]
