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
from app.application.ai_telemetry import PriceTable, build_event
from app.application.visitors import VisitorsService
from app.domain.llm import LlmRequest, LlmResponse
from app.infrastructure.llm import LlmProviderError, LlmRateLimitError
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
    if not isinstance(payload, dict) or set(payload) != {"message", "history"}:
        return jsonify(error="invalid_request"), 400
    message = payload["message"]
    if not isinstance(message, str) or not 1 <= len(message.strip()) <= 4000:
        return jsonify(error="invalid_request"), 400
    history = payload["history"]
    if not isinstance(history, list) or len(history) > 10 or any(
        not isinstance(item, dict) or set(item) != {"role", "content"}
        or item["role"] not in {"user", "assistant"}
        or not isinstance(item["content"], str) or len(item["content"]) > 400
        for item in history
    ):
        return jsonify(error="invalid_request"), 400
    import json
    context_text = json.dumps(history, ensure_ascii=False)
    if len(context_text) > 4500:
        return jsonify(error="invalid_request"), 400
    registry = current_app.extensions.get("koinon_tool_registry")
    if not isinstance(registry, ToolRegistry):
        return jsonify(error="dependency_unavailable"), 503
    sink = current_app.extensions.get("koinon_ai_usage_sink")
    if sink is None and not settings.testing:
        return jsonify(error="dependency_unavailable"), 503
    responses: list[LlmResponse] = []
    tools_executed: list[str] = []
    context = tenant_context()
    try:
        telemetry_request_id = str(uuid.UUID(g.request_id))
    except (ValueError, AttributeError):
        telemetry_request_id = str(uuid.uuid4())

    def record(status: str, error_code: str | None) -> None:
        if sink is None:
            return
        prices = current_app.extensions["koinon_ai_prices"]
        assert isinstance(prices, PriceTable)
        event = build_event(telemetry_request_id, context.organization_id, responses,
                            tools_executed, status, error_code, prices)
        try:
            sink.record(g.access_token, context.principal.subject, event)
        except (SupabaseDenied, SupabaseUnavailable):
            logger.error("ai_telemetry_write_failed", extra=request_log_context())
            if status == "success":
                raise

    try:
        response = run_tool_loop(
            current_app.extensions["koinon_ai_provider"], registry,
            LlmRequest(
                "Recent conversation: " + context_text + "\nCurrent request: " + message.strip(),
                system_instruction=(
                "Responda em português. Para dados da organização, solicite uma ferramenta "
                "registrada com JSON {\"tool_call\":{\"name\":\"...\",\"arguments\":{}}}. "
                "Nunca invente dados ou execute escrita."
            )), g.access_token, context,
            on_model_call=responses.append, on_tool_call=tools_executed.append,
            require_tool_result=True,
        )
    except ToolAuthorizationError:
        record("forbidden", "tool_forbidden")
        return jsonify(error="forbidden"), 403
    except SupabaseDenied:
        record("forbidden", "data_forbidden")
        return jsonify(error="forbidden"), 403
    except (StructuredResponseError, SupabaseUnavailable):
        record("error", "dependency_unavailable")
        return jsonify(error="dependency_unavailable"), 503
    except TimeoutError:
        record("timeout", "timeout")
        return jsonify(error="timeout"), 504
    except LlmRateLimitError:
        record("error", "rate_limited")
        return jsonify(error="dependency_unavailable"), 503
    except LlmProviderError:
        record("error", "provider_unavailable")
        return jsonify(error="dependency_unavailable"), 503
    try:
        record("success", None)
    except (SupabaseDenied, SupabaseUnavailable):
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
