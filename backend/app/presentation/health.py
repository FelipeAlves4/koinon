from __future__ import annotations

from flask import Blueprint, Response, current_app, jsonify

from app.infrastructure.health import DependencyHealthService

health_blueprint = Blueprint("health", __name__)


@health_blueprint.get("/health/live")
def live() -> tuple[Response, int]:
    return jsonify(status="live"), 200


@health_blueprint.get("/health/ready")
def ready() -> tuple[Response, int]:
    health = current_app.extensions["koinon_health"]
    assert isinstance(health, DependencyHealthService)
    result = health.readiness()
    return jsonify(result), 200 if result["status"] == "ready" else 503
