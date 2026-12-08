"""AUTH-01B.2 endpoints. Registered always, served only when the service is wired.

Tokens travel in the Authorization header (Supabase) and JSON body (Firebase).
No cookie is read, JSON is mandatory (forcing a CORS preflight) and a browser
Origin, when present, must be an allowed origin: this is the CSRF boundary.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable

from flask import Blueprint, Response, current_app, g, jsonify, request

from app.application.authorization import AuthenticationError
from app.application.identity import (
    IdentityDependencyUnavailable,
    IdentityFlowError,
    IdentityService,
)
from app.presentation.authentication import bearer_token
from app.shared.observability import request_log_context

identity_blueprint = Blueprint("identity", __name__)
logger = logging.getLogger("koinon.audit")
_MAX_TOKEN_LENGTH = 8192

Result = tuple[Response, int]


def _service() -> IdentityService | None:
    service = current_app.extensions.get("koinon_identity_service")
    return service if isinstance(service, IdentityService) else None


def _request_uuid() -> uuid.UUID:
    try:
        return uuid.UUID(str(g.get("request_id", "")))
    except ValueError:
        return uuid.uuid4()


def _error(code: str, status: int) -> Result:
    return jsonify(error=code), status


def _guard() -> Result | None:
    if request.mimetype != "application/json":
        return _error("unsupported_media_type", 415)
    origin = request.headers.get("Origin")
    allowed = current_app.extensions["koinon_settings"].cors_allowed_origins
    if origin is not None and origin.rstrip("/") not in allowed:
        return _error("origin_not_allowed", 403)
    if request.headers.get("Sec-Fetch-Site") == "cross-site" and origin is None:
        return _error("origin_not_allowed", 403)
    return None


def _body(keys: frozenset[str]) -> dict[str, object] | None:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or set(payload) != keys:
        return None
    return payload


def _token(value: object) -> str | None:
    if isinstance(value, str) and 1 <= len(value) <= _MAX_TOKEN_LENGTH:
        return value
    return None


def _run(event: str, action: Callable[[uuid.UUID], Result]) -> Result:
    if _service() is None:
        return _error("not_found", 404)
    rejected = _guard()
    if rejected is not None:
        return rejected
    request_id = _request_uuid()
    try:
        response = action(request_id)
        outcome = "success"
    except IdentityFlowError as error:
        response = _error(error.code, error.http_status)
        outcome = error.code
    except AuthenticationError:
        response = _error("unauthenticated", 401)
        outcome = "unauthenticated"
    except IdentityDependencyUnavailable:
        response = _error("dependency_unavailable", 503)
        outcome = "dependency_unavailable"
    # Event and outcome only: never tokens, subjects, challenges or e-mail.
    logger.info("identity_%s_%s", event, outcome, extra=request_log_context())
    return response


@identity_blueprint.post("/identity/firebase/provision")
def provision_firebase() -> Result:
    def action(request_id: uuid.UUID) -> Result:
        body = _body(frozenset({"firebase_id_token"}))
        token = _token(body.get("firebase_id_token")) if body else None
        if token is None:
            return _error("invalid_request", 400)
        service = _service()
        assert service is not None
        status = service.provision_firebase(token, request_id)
        # The client must force-refresh its ID token to receive the role claim.
        return jsonify(status=status, refresh_id_token=True), 200

    return _run("firebase_provision", action)


@identity_blueprint.post("/identity/links/firebase/challenge")
def start_firebase_link() -> Result:
    def action(request_id: uuid.UUID) -> Result:
        body = _body(frozenset({"firebase_id_token"}))
        firebase_token = _token(body.get("firebase_id_token")) if body else None
        if firebase_token is None:
            return _error("invalid_request", 400)
        service = _service()
        assert service is not None
        challenge = service.start_link(bearer_token(), firebase_token, request_id)
        return jsonify(
            status="confirmation_required",
            challenge_id=str(challenge.challenge_id),
            challenge=challenge.challenge,
            expires_at=challenge.expires_at,
        ), 201

    return _run("link_challenge", action)


@identity_blueprint.post("/identity/links/firebase/confirm")
def confirm_firebase_link() -> Result:
    def action(request_id: uuid.UUID) -> Result:
        body = _body(frozenset({"firebase_id_token", "challenge_id", "challenge", "confirm"}))
        if body is None or body.get("confirm") is not True:
            return _error("confirmation_required", 400)
        firebase_token = _token(body.get("firebase_id_token"))
        challenge = body.get("challenge")
        try:
            challenge_id = uuid.UUID(str(body.get("challenge_id")))
        except ValueError:
            return _error("invalid_request", 400)
        if firebase_token is None or not isinstance(challenge, str):
            return _error("invalid_request", 400)
        service = _service()
        assert service is not None
        status = service.confirm_link(
            bearer_token(), firebase_token, challenge_id, challenge, request_id)
        return jsonify(status=status, refresh_id_token=True), 200

    return _run("link_confirm", action)


@identity_blueprint.post("/identity/links/firebase/unlink")
def unlink_firebase() -> Result:
    def action(request_id: uuid.UUID) -> Result:
        body = _body(frozenset({"confirm"}))
        if body is None or body.get("confirm") is not True:
            return _error("confirmation_required", 400)
        service = _service()
        assert service is not None
        status = service.unlink_firebase(bearer_token(), request_id)
        return jsonify(status=status), 200

    return _run("firebase_unlink", action)
