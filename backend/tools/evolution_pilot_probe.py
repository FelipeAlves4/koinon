"""Sonda MANUAL do piloto Evolution, com o adaptador REAL do Salmo23 (EvolutionProvider).

Sem banco, fila nem .env. A chave vem de arquivo modo 600 (--key-file), nunca de argumento;
QR e telefone nunca vão para log.
  python tools/evolution_pilot_probe.py --base-url http://127.0.0.1:18081 \
      --key-file KEY --instance pilot-a qr
Subcomandos: health | qr (cria a instância se faltar e mostra o QR com qrencode) | state |
send | logout. `send` pede o destinatário sem eco e exige digitar ENVIAR: um texto, um
destinatário, nunca em lote.
"""
from __future__ import annotations

import argparse
import getpass
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.domain.whatsapp_provider import ProviderError  # noqa: E402
from app.infrastructure.whatsapp_providers.evolution import EvolutionProvider  # noqa: E402

_LOOPBACK = re.compile(r"^http://(127\.0\.0\.1|localhost):[0-9]{2,5}$")


def _key(path: str) -> str:
    p = Path(path)
    if not p.is_file() or (p.stat().st_mode & 0o077):
        raise SystemExit("key-file deve existir com modo 600.")
    return p.read_text(encoding="utf-8").strip()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--key-file", required=True)
    ap.add_argument("--instance", required=True)
    ap.add_argument("cmd", choices=["health", "qr", "state", "send", "logout"])
    a = ap.parse_args(argv)
    if not _LOOPBACK.fullmatch(a.base_url):
        raise SystemExit("o piloto só aceita http://127.0.0.1:<porta> (loopback).")
    prov = EvolutionProvider(a.base_url, _key(a.key_file), a.base_url)
    try:
        if a.cmd == "health":
            print("health:", prov.health_check())
        elif a.cmd == "state":
            print("estado:", prov.get_connection_status(a.instance).state.value)
        elif a.cmd == "logout":
            print("estado:", prov.disconnect(a.instance).state.value)
        elif a.cmd == "qr":
            try:
                print("estado:", prov.get_connection_status(a.instance).state.value)
            except ProviderError as exc:
                print("instância ausente; criando:", exc.code)
                print("estado:", prov.create_connection(a.instance).state.value)
            for attempt in range(1, 4):
                try:
                    qr = prov.get_pairing_qr(a.instance)
                    break
                except ProviderError as exc:
                    print(f"QR não pronto (tentativa {attempt}/3): {exc.code}")
                    time.sleep(5)
            else:
                print("SEM QR após 3 tentativas: registre e pare (não insista).")
                return 2
            fd, name = tempfile.mkstemp(prefix="evo-qr-")
            os.write(fd, qr.payload.encode())
            os.close(fd)
            if shutil.which("qrencode"):
                subprocess.run(["qrencode", "-t", "ANSIUTF8", "-r", name], check=False)
            else:
                print("apt install qrencode; depois: qrencode -t ANSIUTF8 -r", name)
            print("QR expira em ~60 s; apague depois: shred -u", name)
        elif a.cmd == "send":
            rec = getpass.getpass("Destinatário de TESTE (dígitos com DDI; sem eco): ").strip()
            text = input("Texto: ")[:200]
            if input("Digite ENVIAR para enviar UMA mensagem: ") != "ENVIAR":
                print("Cancelado.")
                return 1
            out = prov.send_text(a.instance, rec, text)
            print("resultado:", out.state.value, "id:", "ok" if out.external_message_id else "-")
    except ProviderError as exc:
        print("erro do provedor:", exc.code or type(exc).__name__)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
