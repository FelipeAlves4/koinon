"""Envio ÚNICO e manual pela Cloud API oficial da Meta (desenvolvimento / número de teste).

Reaproveita o adaptador oficial existente (CloudWhatsAppProvider). Não grava nada, não usa
banco, fila nem worker e não lê .env: token e telefone são digitados (sem eco, nunca em
argumento, nunca impressos) e uma mensagem só sai depois de você digitar ENVIAR.
Uso, de uma máquina com saída para graph.facebook.com (nunca na produção):
    python tools/cloud_send_once.py [--text]
Sem --text: modelo `hello_world` (en_US), que a Meta permite ao número de teste sem janela.
Com --text: texto livre, que a Meta só entrega até 24 h depois de o destinatário escrever.
"""
from __future__ import annotations

import argparse
import getpass
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.infrastructure.whatsapp import CloudWhatsAppProvider  # noqa: E402

_DIGITS = re.compile(r"[0-9]{8,15}")


def run(provider: Any, token: str, waba: str, number_id: str, recipient: str,
        text: str | None, confirm: str, out: Any = print) -> int:
    info = provider.check(token, number_id, waba)
    if not info.ok:
        out(f"Validação do número recusada ({info.error_code}). Nada foi enviado.")
        return 2
    out(f"Número validado: {info.verified_name or '?'} · qualidade {info.quality or '?'}.")
    if confirm != "ENVIAR":
        out("Cancelado: nada foi enviado.")
        return 1
    message: dict[str, Any] = {"phoneNumberId": number_id, "to": recipient}
    if text:
        message.update(kind="livre", text=text)
    else:
        message.update(kind="modelo", template={
            "name": "hello_world", "language": "en_US", "parameters": []})
    result = provider.send(token, message)
    line = f"Resultado: {result.outcome}"
    if result.error_code:
        line += f" · código {result.error_code}"
    if result.message_id:
        line += f" · id …{result.message_id[-8:]}"
    out(line)
    return 0 if result.outcome == "accepted" else 3


def main() -> int:
    parser = argparse.ArgumentParser(description="Envio único pela Cloud API oficial")
    parser.add_argument("--text", action="store_true",
                        help="texto livre (exige janela de 24 h aberta pelo destinatário)")
    parser.add_argument("--version", default="v27.0")
    args = parser.parse_args()
    token = getpass.getpass("Token de acesso (não aparece): ").strip()
    waba = input("WABA ID: ").strip()
    number_id = input("Phone Number ID (do número de teste): ").strip()
    recipient = getpass.getpass("Destinatário verificado na Meta, só dígitos com DDI: ").strip()
    if len(token) < 20 or not _DIGITS.fullmatch(recipient):
        print("Token curto ou telefone inválido (só dígitos com DDI). Nada foi enviado.")
        return 2
    text = input("Texto livre: ").strip() if args.text else None
    confirm = input("Digite ENVIAR para enviar UMA mensagem ao destinatário de teste: ").strip()
    provider = CloudWhatsAppProvider(args.version)
    return run(provider, token, waba, number_id, recipient, text, confirm)


if __name__ == "__main__":
    sys.exit(main())
