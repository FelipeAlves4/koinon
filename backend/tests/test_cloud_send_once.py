import importlib.util
from pathlib import Path

from app.application.whatsapp import NumberInfo, SendResult

_spec = importlib.util.spec_from_file_location(
    "cloud_send_once", Path(__file__).resolve().parents[1] / "tools" / "cloud_send_once.py")
tool = importlib.util.module_from_spec(_spec)  # type: ignore[arg-type]
_spec.loader.exec_module(tool)  # type: ignore[union-attr]


class Fake:
    def __init__(self, ok=True):
        self.ok, self.sent = ok, []

    def check(self, token, number_id, waba):
        code = None if self.ok else "190"
        return NumberInfo(ok=self.ok, verified_name="Teste", quality="GREEN", error_code=code)

    def send(self, token, message):
        self.sent.append(message)
        return SendResult("accepted", message_id="wamid.ABCDEFGH12345678")


def test_sends_template_only_after_typed_confirmation():
    lines, fake = [], Fake()
    args = (fake, "t" * 30, "1", "2", "5511999990000", None, "ENVIAR", lines.append)
    assert tool.run(*args) == 0
    assert fake.sent[0]["template"]["name"] == "hello_world"
    assert not any("5511999990000" in line or "t" * 30 in line for line in lines)


def test_no_send_without_confirmation_or_when_number_rejected():
    fake = Fake()
    assert tool.run(fake, "t" * 30, "1", "2", "5511999990000", None, "", lambda _: None) == 1
    assert fake.sent == []
    bad = Fake(ok=False)
    assert tool.run(bad, "t" * 30, "1", "2", "5511999990000", None, "ENVIAR", lambda _: None) == 2
    assert bad.sent == []
