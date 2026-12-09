"""Server-to-server endpoints behind the Next.js public signup page."""
from __future__ import annotations

import hmac
import json
import logging
import re
from uuid import UUID

from flask import Blueprint, current_app, jsonify, request
from flask.typing import ResponseReturnValue

from app.infrastructure.signup import SignupUnavailable

signup_blueprint = Blueprint("signup", __name__)

MAX_BODY_BYTES = 6144
_SLUG = re.compile(r"[A-Za-z0-9_-]{22}")
_CLIENT_HASH = re.compile(r"[0-9a-f]{64}")
_STATUS = {"accepted": 200, "invalid": 400, "unavailable": 404, "outdated": 409,
           "rate_limited": 429}


def _reply(outcome: str, status: int) -> ResponseReturnValue:
    response = jsonify({"outcome": outcome})
    response.headers["Cache-Control"] = "no-store"
    return response, status


def _gateway() -> object | None:
    """Only the web server, holding the shared token, may reach the database."""
    gateway = current_app.extensions.get("koinon_signup_gateway")
    expected = current_app.extensions.get("koinon_signup_token")
    supplied = request.headers.get("X-Koinon-Forms-Token", "")
    if not gateway or not expected or not hmac.compare_digest(
            supplied.encode(), expected.encode()):
        return None
    return gateway  # type: ignore[no-any-return]


@signup_blueprint.get("/public/signup/<slug>")
def public_link(slug: str) -> ResponseReturnValue:
    gateway = _gateway()
    if gateway is None or not _SLUG.fullmatch(slug):
        return _reply("unavailable", 404)
    try:
        link = gateway.public_link(slug)  # type: ignore[attr-defined]
    except SignupUnavailable:
        logging.getLogger("koinon.audit").error("signup_gateway_unavailable")
        return _reply("error", 503)
    if link is None:
        return _reply("unavailable", 404)
    response = jsonify(link)
    response.headers["Cache-Control"] = "no-store"
    return response


@signup_blueprint.post("/public/signup/<slug>")
def submit(slug: str) -> ResponseReturnValue:
    gateway = _gateway()
    if gateway is None or not _SLUG.fullmatch(slug):
        return _reply("unavailable", 404)
    if request.content_length is None or request.content_length > MAX_BODY_BYTES:
        return _reply("invalid", 413)
    try:
        body = json.loads(request.get_data())
        version, mode, data = body["version"], body["mode"], body["data"]
        key = UUID(body["idempotencyKey"])
        client_hash = body.get("clientHash")
        if (not isinstance(version, int) or isinstance(version, bool)
                or not 0 < version < 1_000_000 or mode not in ("quick", "full")
                or not isinstance(data, dict)):
            raise ValueError
        if client_hash is not None and not _CLIENT_HASH.fullmatch(str(client_hash)):
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
        return _reply("invalid", 400)
    try:
        outcome = gateway.submit(  # type: ignore[attr-defined]
            slug, version, key, mode, data, client_hash)
    except SignupUnavailable:
        logging.getLogger("koinon.audit").error("signup_gateway_unavailable")
        return _reply("error", 503)
    return _reply(outcome, _STATUS.get(outcome, 503))
