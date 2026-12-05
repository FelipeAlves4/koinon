"""Local synthetic Flask server used by the cross-language Connect integration test."""
from __future__ import annotations

import sys
from dataclasses import replace
from datetime import date

from werkzeug.serving import make_server

from app import create_app
from app.application.ai_gateway import MonthlyVisitorsTool, TenantCountTool, ToolRegistry
from app.application.authorization import AuthenticationError, AuthorizationService
from app.application.visitors import VisitorsService
from app.domain.auth import AuthenticatedPrincipal, Membership, Organization
from app.domain.visitors import MonthlyVisitors
from app.infrastructure.cache import RedisCache
from tests.test_health import settings

ORGANIZATION_ID = "11111111-1111-4111-8111-111111111111"


class Auth:
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        if token != "synthetic-jwt":
            raise AuthenticationError("invalid")
        return AuthenticatedPrincipal("22222222-2222-4222-8222-222222222222")


class Tenants:
    def active_membership(self, token: str, user_id: str, organization_id: str):
        if organization_id != ORGANIZATION_ID:
            return None
        return Membership(organization_id, user_id, "gestor", True)

    def organization(self, token: str, organization_id: str):
        return Organization(organization_id, "active")


class Visitors:
    def count_new_visitors(self, token: str, organization_id: str,
                           month_start: date, month_end: date) -> MonthlyVisitors:
        assert token == "synthetic-jwt" and organization_id == ORGANIZATION_ID
        return MonthlyVisitors(organization_id, month_start, 4)


class Counts:
    def select(self, table, query, token, page=None, count_exact=False):
        assert token == "synthetic-jwt"
        assert query["organization_id"] == f"eq.{ORGANIZATION_ID}"
        return [], 7


def main() -> None:
    app = create_app(replace(settings(), ai_connect_enabled=True))
    app.extensions["koinon_auth_provider"] = Auth()
    app.extensions["koinon_authorization"] = AuthorizationService(Tenants())
    visitors = VisitorsService(Visitors(), RedisCache(None, "synthetic"))
    app.extensions["koinon_tool_registry"] = ToolRegistry([
        MonthlyVisitorsTool(visitors), *(TenantCountTool(name, Counts()) for name in (
            "get_pending_followups", "get_overdue_tasks", "get_organization_metrics",
        )),
    ])
    server = make_server("127.0.0.1", int(sys.argv[1]), app)
    server.serve_forever()


if __name__ == "__main__":
    main()
