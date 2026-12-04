from __future__ import annotations

import logging
import uuid

from flask import Blueprint, Response, current_app, g, jsonify

from app.application.visitors import VisitorsService
from app.infrastructure.supabase import SupabaseDenied, SupabaseUnavailable
from app.presentation.authentication import require_tenant, tenant_context
from app.shared.observability import request_log_context

connect_blueprint = Blueprint("connect", __name__)
logger = logging.getLogger("koinon.audit")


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
