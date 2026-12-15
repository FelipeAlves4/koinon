"""Communication Center API: provider-neutral WhatsApp channels for one organization.

Every route is manager-only through ``require_tenant``; the organization comes from the
authorized path, never from the body. Responses carry only normalized, minimal fields:
no provider payloads, credentials, instance ids, phone numbers or message text.
"""
from __future__ import annotations

import hmac
import json
import logging
import re
import uuid
from datetime import datetime
from typing import Any

import click
from flask import Blueprint, Response, current_app, jsonify, request
from flask.cli import AppGroup
from flask.typing import ResponseReturnValue

from app.application.identity import IdentityDependencyUnavailable
from app.application.whatsapp import valid_signature
from app.application.whatsapp_channels import (
    PURPOSES,
    Channel,
    ChannelAccessDenied,
    ChannelConflict,
    ChannelProviderMismatch,
    ChannelService,
    IdempotencyConflict,
    SendRefused,
    SimulationDisabled,
    valid_webhook_secret,
)
from app.domain.whatsapp_provider import (
    Capabilities,
    ProviderConfigurationError,
    ProviderDisabled,
    ProviderError,
    ProviderProtocolError,
    ProviderRateLimited,
    ProviderTimeout,
)
from app.infrastructure.whatsapp import WhatsAppUnavailable
from app.infrastructure.whatsapp_providers.cloud import CloudChannelProvider
from app.infrastructure.whatsapp_providers.evolution import EvolutionProvider
from app.infrastructure.whatsapp_providers.mock import MockWhatsAppProvider
from app.presentation.authentication import require_tenant, tenant_context

channels_blueprint = Blueprint("whatsapp_channels", __name__)
channels_cli = AppGroup("whatsapp-channels", help="Maintenance of provider-neutral channels.")
logger = logging.getLogger("koinon.audit")

_BASE = "/communication/organizations/<uuid:organization_id>/channels"
_MANAGER = frozenset({"gestor"})
_MAX_LIMIT = 50
_KEY = re.compile(r"[A-Za-z0-9._:-]{8,120}")
_CURSOR = re.compile(r"(\d{4}-\d{2}-\d{2}T[0-9:.+-]+Z?)\|([0-9a-f-]{36})")
_ACTIVITY_KINDS = frozenset({
    "channel_created", "pairing_requested", "state_changed", "disconnected",
    "message_submitted", "message_accepted", "message_sent", "message_delivered",
    "message_read", "message_failed", "message_uncertain", "message_received", "reconciled"})
_SEND_ERRORS: dict[str, tuple[str, int]] = {
    "invalid_text": ("invalid_request", 422),
    "invalid_purpose": ("invalid_request", 422),
    "invalid_idempotency_key": ("invalid_request", 400),
    "invalid_simulation": ("invalid_request", 422),
    "recipient_not_authorized": ("recipient_not_authorized", 422),
    "channel_not_connected": ("channel_not_connected", 409),
    "not_awaiting_pairing": ("not_awaiting_pairing", 409),
    "message_not_found": ("not_found", 404),
    "provider_mismatch": ("provider_mismatch", 409),
    "outside_window": ("outside_window", 422),
    "template_not_available": ("template_not_available", 422),
    "templates_unavailable": ("templates_unavailable", 409),
    "recipient_policy_unavailable": ("dependency_unavailable", 503),
    "idempotency_unavailable": ("dependency_unavailable", 503),
    "sending_paused": ("sending_paused", 423),
    "single_send_disabled": ("module_unavailable", 503),
}
_CAPABILITIES: dict[str, Capabilities] = {
    "mock": MockWhatsAppProvider.capabilities,
    "evolution": EvolutionProvider.capabilities,
    "cloud": CloudChannelProvider.capabilities,
}


def _error(code: str, status: int) -> tuple[Response, int]:
    response = jsonify(error=code)
    response.headers["Cache-Control"] = "no-store"
    return response, status


def _json(body: dict[str, Any], status: int = 200) -> tuple[Response, int]:
    response = jsonify(body)
    response.headers["Cache-Control"] = "no-store"
    return response, status


def _service() -> ChannelService | None:
    service = current_app.extensions.get("koinon_channel_service")
    return service if isinstance(service, ChannelService) else None


def channel_view(channel: Channel) -> dict[str, Any]:
    caps = _CAPABILITIES.get(channel.provider)
    return {
        "id": channel.id, "provider": channel.provider, "state": channel.state.value,
        "simulated": channel.simulated, "lastChangeAt": channel.last_change_at,
        "lastFailure": channel.last_failure_code,
        "phoneNumber": channel.phone_number, "sendingPaused": channel.sending_paused,
        "capabilities": None if caps is None else {
            "qrPairing": caps.qr_pairing, "deliveryReceipts": caps.delivery_receipts,
            "officialApi": caps.official_api},
    }


def _limit() -> int | None:
    raw = request.args.get("limit", "20")
    if not raw.isdigit() or not 1 <= int(raw) <= _MAX_LIMIT:
        return None
    return int(raw)


def _cursor() -> tuple[str, str] | None:
    """None when absent; ValueError when present but malformed."""
    raw = request.args.get("cursor")
    if raw is None:
        return None
    found = _CURSOR.fullmatch(raw)
    if found is None:
        raise ValueError("cursor")
    return found.group(1), found.group(2)


def _paging() -> tuple[int, tuple[str, str] | None] | None:
    limit = _limit()
    try:
        cursor = _cursor()
    except ValueError:
        return None
    return None if limit is None else (limit, cursor)


def _page(service_page: dict[str, Any], limit: int,
          shape: Any) -> dict[str, Any]:
    rows = service_page["items"]
    more = len(rows) > limit
    kept = rows[:limit]
    next_cursor = f"{kept[-1]['createdAt']}|{kept[-1]['id']}" if more and kept else None
    return {"items": [shape(row) for row in kept], "nextCursor": next_cursor, "limit": limit}


_FAILURES = {
    "recipient_not_authorized": "Destinatário sem autorização de contato.",
    "stuck_processing": "O envio ficou sem confirmação.",
    "131030": "O destinatário não está na lista de autorizados da conta de teste da Meta.",
    "131047": "Fora da janela de 24 horas: use um modelo aprovado.",
    "131026": "A mensagem não pôde ser entregue a este número.",
    "131049": "O WhatsApp não entregou a mensagem para proteger a qualidade do número.",
    "131051": "Tipo de mensagem não suportado.",
    "130472": "O número recebe experimento de entrega e não foi enviado.",
    "131000": "Falha temporária do WhatsApp. Confirme no histórico antes de reenviar.",
    "provider_auth_failed": "A conexão com a Meta precisa de atenção do operador.",
    "provider_unavailable": "A Meta não respondeu; nada foi enviado.",
    "provider_rejected": "A Meta recusou a mensagem.",
    "provider_timeout": "A Meta não confirmou: a entrega é incerta.",
    "cloud_not_configured": "Número da Meta não configurado para esta igreja.",
}


def _failure(code: Any) -> str | None:
    if not isinstance(code, str) or not code:
        return None
    return _FAILURES.get(code, "O provedor não concluiu a operação.")


def _message_view(row: dict[str, Any], simulated: bool) -> dict[str, Any]:
    return {"id": row["id"], "direction": row["direction"], "state": row["state"],
            "simulated": simulated, "purpose": row.get("purpose"),
            "recipient": row.get("personName"), "contentStored": False,
            "length": row.get("bodyLength"), "failure": _failure(row.get("failureCode")),
            "createdAt": row["createdAt"], "updatedAt": row["updatedAt"]}


_ACTIVITY_TEXT = {
    "channel_created": "Conexão criada",
    "pairing_requested": "Pareamento solicitado",
    "state_changed": "Estado da conexão alterado",
    "disconnected": "Conexão desconectada",
    "message_submitted": "Envio solicitado",
    "message_accepted": "Mensagem aceita pelo provedor",
    "message_sent": "Mensagem enviada",
    "message_delivered": "Mensagem entregue",
    "message_read": "Mensagem lida",
    "message_failed": "Falha no envio",
    "message_uncertain": "Entrega incerta",
    "message_received": "Mensagem recebida",
    "reconciled": "Envio sem confirmação marcado como incerto",
}


def _activity_view(row: dict[str, Any]) -> dict[str, Any]:
    return {"id": row["id"], "type": row["kind"],
            "description": _ACTIVITY_TEXT.get(row["kind"], "Atividade"),
            "state": row.get("detail") if row["kind"] == "state_changed" else None,
            "messageId": row.get("messageId"), "createdAt": row["createdAt"]}


def _guarded(call: Any) -> ResponseReturnValue:
    service = _service()
    if service is None:
        return _error("not_found", 404)
    try:
        return call(service)  # type: ignore[no-any-return]
    except ChannelAccessDenied:
        return _error("not_found", 404)
    except (ChannelConflict, IdempotencyConflict) as error:
        return _error("idempotency_conflict" if isinstance(error, IdempotencyConflict)
                      else "channel_exists", 409)
    except ChannelProviderMismatch:
        return _error("provider_mismatch", 409)
    except SimulationDisabled:
        return _error("not_found", 404)
    except SendRefused as error:
        code, status = _SEND_ERRORS.get(error.code, ("invalid_request", 422))
        return _error(code, status)
    except ProviderRateLimited:
        return _error("rate_limited", 429)
    except ProviderProtocolError as error:
        if error.code == "not_awaiting_pairing":
            return _error("not_awaiting_pairing", 409)
        return _error("dependency_unavailable", 503)
    except (ProviderDisabled, ProviderConfigurationError):
        return _error("module_unavailable", 503)
    except ProviderTimeout:
        return _error("dependency_unavailable", 503)
    except (ProviderError, WhatsAppUnavailable, IdentityDependencyUnavailable):
        return _error("dependency_unavailable", 503)


@channels_blueprint.get(_BASE)  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def list_channels(organization_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json({"items": [
        channel_view(c) for c in s.list_channels(tenant_context())]}))


@channels_blueprint.get(_BASE + "/providers")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def available_providers(organization_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json({"items": [
        {"provider": name} for name in s.available_providers(tenant_context())]}))


@channels_blueprint.post(_BASE)  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def create_channel(organization_id: uuid.UUID) -> ResponseReturnValue:
    body = request.get_json(silent=True)
    if (not isinstance(body, dict) or set(body) != {"provider"}
            or body.get("provider") not in {"mock", "cloud", "evolution"}):
        return _error("invalid_request", 400)
    return _guarded(lambda s: _json(channel_view(
        s.create_channel(tenant_context(), body["provider"])), 201))


@channels_blueprint.get(_BASE + "/<uuid:channel_id>")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def get_channel(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json(channel_view(
        s.get_channel(tenant_context(), str(channel_id)))))


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/refresh")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def refresh(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    def run(service: ChannelService) -> ResponseReturnValue:
        limiter = current_app.extensions.get("koinon_rate_limiter")
        if limiter is not None and not limiter.allow(
                "wa-channel-status", str(organization_id), 15, 60):
            return _error("rate_limited", 429)
        return _json(channel_view(service.refresh_status(tenant_context(), str(channel_id))))
    return _guarded(run)


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/pairing")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def pairing(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    def run(service: ChannelService) -> ResponseReturnValue:
        limiter = current_app.extensions.get("koinon_rate_limiter")
        if limiter is not None and not limiter.allow(
                "wa-channel-pairing", str(organization_id), 6, 60):
            return _error("rate_limited", 429)
        qr = service.pairing_qr(tenant_context(), str(channel_id))
        expires: datetime | None = qr.expires_at
        # Transient by design: returned once, never stored, logged or cached.
        return _json({"code": qr.payload, "simulated": qr.simulated,
                      "expiresAt": expires.isoformat() if expires else None})
    return _guarded(run)


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/disconnect")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def disconnect(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json(channel_view(
        s.disconnect(tenant_context(), str(channel_id)))))


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/pause")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def pause_sending(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    body = request.get_json(silent=True)
    if (not isinstance(body, dict) or set(body) != {"paused"}
            or not isinstance(body["paused"], bool)):
        return _error("invalid_request", 400)
    return _guarded(lambda s: _json(channel_view(
        s.set_sending_paused(tenant_context(), str(channel_id), body["paused"]))))


@channels_blueprint.get(_BASE + "/<uuid:channel_id>/messages")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def messages(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    paging = _paging()
    if paging is None:
        return _error("invalid_request", 400)
    limit, cursor = paging

    def run(service: ChannelService) -> ResponseReturnValue:
        context = tenant_context()
        simulated = service.get_channel(context, str(channel_id)).simulated
        page = service.messages(context, str(channel_id), limit, cursor)
        return _json(_page(page, limit, lambda r: _message_view(r, simulated)))
    return _guarded(run)


@channels_blueprint.get(_BASE + "/<uuid:channel_id>/events")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def events(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    paging = _paging()
    kind = request.args.get("type")
    if paging is None or (kind is not None and kind not in _ACTIVITY_KINDS):
        return _error("invalid_request", 400)
    limit, cursor = paging
    return _guarded(lambda s: _json(_page(
        s.activity(tenant_context(), str(channel_id), limit, cursor, kind),
        limit, _activity_view)))


@channels_blueprint.get(_BASE + "/<uuid:channel_id>/summary")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def summary(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json(s.summary(tenant_context(), str(channel_id))))


@channels_blueprint.get(_BASE + "/recipients")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def recipients(organization_id: uuid.UUID) -> ResponseReturnValue:
    purpose = request.args.get("purpose", "comunicados")
    search = request.args.get("q")
    if purpose not in PURPOSES or (search is not None and len(search) > 80):
        return _error("invalid_request", 400)
    return _guarded(lambda s: _json({"items": s.recipient_options(
        tenant_context(), purpose, search or None, 50)}))


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/messages")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def send(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    key = request.headers.get("Idempotency-Key", "")
    body = request.get_json(silent=True)
    if not _KEY.fullmatch(key):
        return _error("invalid_request", 400)
    if (not isinstance(body, dict) or not set(body) <= {"personId", "text", "purpose"}
            or not isinstance(body.get("personId"), str)
            or not isinstance(body.get("text"), str)
            or not isinstance(body.get("purpose", "comunicados"), str)):
        return _error("invalid_request", 400)
    try:
        uuid.UUID(body["personId"])
    except ValueError:
        return _error("invalid_request", 400)
    limiter = current_app.extensions.get("koinon_rate_limiter")

    def run(service: ChannelService) -> ResponseReturnValue:
        if limiter is not None and not limiter.allow(
                "wa-channel-send", str(organization_id), 30, 60):
            return _error("rate_limited", 429)
        record = service.send_text(
            tenant_context(), str(channel_id), body["personId"], body["text"], key,
            body.get("purpose", "comunicados"))
        return _json({"id": record.id, "state": record.state.value, "created": record.created,
                      "failure": _failure(record.failure_code)},
                     202 if record.created else 200)
    return _guarded(run)


@channels_blueprint.get(_BASE + "/templates")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def templates(organization_id: uuid.UUID) -> ResponseReturnValue:
    return _guarded(lambda s: _json({"items": [
        {"id": t["id"], "name": t["name"], "language": t["language"],
         "category": t["category"], "purpose": t["purpose"], "body": t["body"],
         "textPositions": t["textPositions"]} for t in s.list_templates(tenant_context())]}))


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/template-messages")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def send_template(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    key = request.headers.get("Idempotency-Key", "")
    body = request.get_json(silent=True)
    texts = body.get("texts") if isinstance(body, dict) else None
    if (not _KEY.fullmatch(key) or not isinstance(body, dict)
            or not set(body) <= {"personId", "templateId", "texts"}
            or not isinstance(body.get("personId"), str)
            or not isinstance(body.get("templateId"), str)
            or (texts is not None and not (
                isinstance(texts, dict) and len(texts) <= 10
                and all(isinstance(k, str) and isinstance(v, str) and len(v) <= 60
                        for k, v in texts.items())))):
        return _error("invalid_request", 400)
    try:
        uuid.UUID(body["personId"])
        uuid.UUID(body["templateId"])
    except ValueError:
        return _error("invalid_request", 400)
    limiter = current_app.extensions.get("koinon_rate_limiter")

    def run(service: ChannelService) -> ResponseReturnValue:
        if limiter is not None and not limiter.allow(
                "wa-channel-send", str(organization_id), 30, 60):
            return _error("rate_limited", 429)
        record = service.send_template(
            tenant_context(), str(channel_id), body["personId"], body["templateId"], texts, key)
        return _json({"id": record.id, "state": record.state.value, "created": record.created,
                      "failure": _failure(record.failure_code)},
                     202 if record.created else 200)
    return _guarded(run)


@channels_blueprint.post(_BASE + "/<uuid:channel_id>/simulate")  # type: ignore[type-var]
@require_tenant(roles=_MANAGER)
def simulate(organization_id: uuid.UUID, channel_id: uuid.UUID) -> ResponseReturnValue:
    settings = current_app.extensions["koinon_settings"]
    if not settings.wa_simulation_enabled:       # development/test only, also in the backend
        return _error("not_found", 404)
    body = request.get_json(silent=True)
    if (not isinstance(body, dict) or not set(body) <= {"kind", "messageId", "eventId"}
            or not isinstance(body.get("kind"), str)):
        return _error("invalid_request", 400)
    message_id, event_id = body.get("messageId"), body.get("eventId")
    for value in (message_id, event_id):
        if value is not None and not isinstance(value, str):
            return _error("invalid_request", 400)
    return _guarded(lambda s: _json({"outcome": s.simulate(
        tenant_context(), str(channel_id), body["kind"], message_id, event_id)}))


@channels_cli.command("reconcile")
@click.option("--window", "window_seconds", default=900, show_default=True,
              type=click.IntRange(60, 86400),
              help="Only messages stuck in processing for longer than this are touched.")
def reconcile_command(window_seconds: int) -> None:
    """Mark messages stuck in 'processing' as delivery_unknown. Never resends anything.

    There is no scheduler for provider channels yet (no Celery beat is configured and no
    real-communication worker is enabled), so an operator or an external cron runs this.
    Idempotent, batch-limited in the database, and safe next to incoming receipts.
    """
    service = current_app.extensions.get("koinon_channel_service")
    if not isinstance(service, ChannelService):
        raise click.ClickException("the Communication Center is not enabled")
    try:
        changed = service.reconcile_stuck(window_seconds)
    except WhatsAppUnavailable:
        raise click.ClickException("the database is unavailable") from None
    click.echo(f"reconciled={changed}")


_WEBHOOK_MAX_BYTES = 1_000_000
_WEBHOOK_RESULTS = {"ok", "duplicate", "ignored", "unknown_channel", "stale"}


@channels_blueprint.post("/communication/whatsapp/evolution/webhook")
def evolution_webhook() -> ResponseReturnValue:
    """Provider callback. Authenticated only by the shared secret header (Evolution 2.3.8 has no
    HMAC); the organization is resolved from the stored channel, never from the payload. The
    answer never reveals whether an instance exists."""
    service = _service()
    if service is None or not service.provider_enabled("evolution"):
        return _error("not_found", 404)
    expected = current_app.extensions["koinon_settings"].evolution_webhook_secret
    if not valid_webhook_secret(request.headers.get("x-salmo23-webhook-secret"), expected):
        logger.warning("whatsapp_webhook rejected: bad secret")
        return _error("unauthorized", 401)
    if (request.content_length or 0) > _WEBHOOK_MAX_BYTES:
        return _error("too_large", 413)
    payload = request.get_json(silent=True)
    if payload is None:
        return _error("invalid_request", 400)
    try:
        result = service.ingest_event("evolution", payload)
    except Exception:  # noqa: BLE001 - provider must retry; no detail is returned
        logger.exception("whatsapp_webhook failed")
        return _error("unavailable", 503)
    logger.info("whatsapp_webhook handled result=%s",
                result if result in _WEBHOOK_RESULTS else "other")
    return _json({"result": "accepted"}, 200)


def _cloud_ready() -> ChannelService | None:
    """Meta webhooks remain independent of the provider selected by any other organization."""
    service = _service()
    return service if service is not None and service.provider_enabled("cloud") else None


@channels_blueprint.get("/communication/whatsapp/cloud/webhook")
def cloud_webhook_verify() -> ResponseReturnValue:
    """Meta's one-time subscription challenge: the shared verify token, nothing else."""
    if _cloud_ready() is None:
        return _error("not_found", 404)
    expected = current_app.extensions["koinon_settings"].whatsapp_verify_token
    provided = request.args.get("hub.verify_token", "")
    if (not expected or request.args.get("hub.mode") != "subscribe"
            or not hmac.compare_digest(expected.encode(), provided.encode())):
        return _error("forbidden", 403)
    challenge = request.args.get("hub.challenge", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", challenge):
        return _error("invalid_request", 400)
    return Response(challenge, 200, mimetype="text/plain")


@channels_blueprint.post("/communication/whatsapp/cloud/webhook")
def cloud_webhook() -> ResponseReturnValue:
    """Signed by Meta over the exact body (X-Hub-Signature-256, app secret). The organization is
    the one stored for the receiving number, never anything the payload says. Answers carry no
    detail about which numbers exist."""
    service = _cloud_ready()
    if service is None:
        return _error("not_found", 404)
    secret = current_app.extensions["koinon_settings"].whatsapp_app_secret
    if (request.content_length or 0) > _WEBHOOK_MAX_BYTES:
        return _error("too_large", 413)
    raw = request.get_data(cache=False)
    if (len(raw) > _WEBHOOK_MAX_BYTES or not secret
            or not valid_signature(raw, request.headers.get("X-Hub-Signature-256", ""), secret)):
        logger.warning("whatsapp_cloud_webhook rejected: bad signature")
        return _error("unauthorized", 401)
    try:
        payload = json.loads(raw)
    except ValueError:
        return _error("invalid_request", 400)
    try:
        result = service.ingest_event("cloud", payload)
    except Exception:  # noqa: BLE001 - Meta retries on a non-2xx; no detail is returned
        logger.exception("whatsapp_cloud_webhook failed")
        return _error("unavailable", 503)
    logger.info("whatsapp_cloud_webhook handled result=%s",
                result if result in _WEBHOOK_RESULTS | {"invalid", "processed"} else "other")
    return _json({"result": "accepted"}, 200)
