from __future__ import annotations

import logging
import uuid

from flask import Blueprint, Response, current_app, g, jsonify, request

from app.application.ai_gateway import (
    StructuredResponseError,
    ToolAuthorizationError,
    ToolRegistry,
    run_tool_loop,
)
from app.application.visitors import VisitorsService
from app.domain.llm import LlmRequest
from app.infrastructure.supabase import SupabaseDenied, SupabaseUnavailable
from app.presentation.authentication import require_tenant, tenant_context
from app.shared.observability import request_log_context

connect_blueprint = Blueprint("connect", __name__)
logger = logging.getLogger("koinon.audit")


@connect_blueprint.post("/connect/organizations/<uuid:organization_id>/ai")  # type: ignore[type-var]
@require_tenant(roles=frozenset({"gestor"}))
def ai_answer(organization_id: uuid.UUID) -> tuple[Response, int]:
    settings = current_app.extensions["koinon_settings"]
    if not settings.ai_connect_enabled:
        return jsonify(error="not_found"), 404
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or set(payload) != {"message"}:
        return jsonify(error="invalid_request"), 400
    message = payload["message"]
    if not isinstance(message, str) or not 1 <= len(message.strip()) <= 4000:
        return jsonify(error="invalid_request"), 400
    registry = current_app.extensions.get("koinon_tool_registry")
    if not isinstance(registry, ToolRegistry):
        return jsonify(error="dependency_unavailable"), 503
    try:
        response = run_tool_loop(
            current_app.extensions["koinon_ai_provider"], registry,
            LlmRequest(message.strip(), system_instruction=(
                "Responda em português. Para dados da organização, solicite uma ferramenta "
                "registrada com JSON {\"tool_call\":{\"name\":\"...\",\"arguments\":{}}}. "
                "Nunca invente dados ou execute escrita."
            )), g.access_token, tenant_context(),
        )
    except ToolAuthorizationError:
        return jsonify(error="forbidden"), 403
    except (StructuredResponseError, SupabaseUnavailable):
        return jsonify(error="dependency_unavailable"), 503
    logger.info("audit_ai_read", extra={**request_log_context(),
        "organization_id": str(organization_id), "action": "ai_read"})
    return jsonify(answer=response.text, provider=response.provider, model=response.model), 200


@connect_blueprint.get("/connect/organizations/<uuid:organization_id>/visitors/month")  # type: ignore[type-var]
@require_tenant(roles=frozenset({"gestor"}))
def monthly_visitors(organization_id: uuid.UUID) -> tuple[Response, int]:
    settings = current_app.extensions["koinon_settings"]
    if not settings.visitors_read_enabled:
        return jsonify(error="not_found"), 404
    service = current_app.extensions["koinon_visitors"]
    assert isinstance(service, VisitorsService)
    context = tenant_context()
    try:
        result = service.current_month(g.access_token, context)
    except SupabaseDenied:
        return jsonify(error="forbidden"), 403
    except SupabaseUnavailable:
        return jsonify(error="dependency_unavailable"), 503
    logger.info(
        "audit_read_monthly_visitors",
        extra={**request_log_context(), "organization_id": str(organization_id), "action": "read"},
    )
    return (
        jsonify(
            organization_id=result.organization_id,
            month_start=result.month_start.isoformat(),
            visitors=result.count,
        ),
        200,
    )
