from __future__ import annotations

from flask import Blueprint, Response, current_app, jsonify

from app.config import Settings

status_blueprint = Blueprint("status", __name__)


@status_blueprint.get("/status")
def status() -> tuple[Response, int]:
    settings = current_app.extensions["koinon_settings"]
    assert isinstance(settings, Settings)
    return jsonify(service="koinon-api", status="ok", environment=settings.environment), 200
