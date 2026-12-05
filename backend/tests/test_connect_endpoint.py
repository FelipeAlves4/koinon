from __future__ import annotations

from dataclasses import replace
from datetime import date

from app import create_app
from app.application.authorization import AuthenticationError, AuthorizationService
from app.application.visitors import VisitorsService
from app.domain.auth import AuthenticatedPrincipal, Membership, Organization
from app.domain.visitors import MonthlyVisitors
from app.infrastructure.cache import RedisCache
from app.infrastructure.supabase import SupabaseUnavailable
from tests.test_health import settings

ORGANIZATION_ID = "11111111-1111-4111-8111-111111111111"


class AuthFixture:
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        if token != "valid":
            raise AuthenticationError("invalid")
        return AuthenticatedPrincipal("user-a")


class TenantFixture:
    def __init__(self, membership: Membership | None, status: str = "active") -> None:
        self.membership = membership
        self.status = status

    def active_membership(
        self, token: str, user_id: str, organization_id: str
    ) -> Membership | None:
        return self.membership

    def organization(self, token: str, organization_id: str) -> Organization:
        return Organization(organization_id, self.status)


class VisitorsFixture:
    def count_new_visitors(
        self, token: str, organization_id: str, month_start: date, month_end: date
    ) -> MonthlyVisitors:
        assert token == "valid"
        return MonthlyVisitors(organization_id, month_start, 4)


class UnavailableTenantFixture(TenantFixture):
    def active_membership(
        self, token: str, user_id: str, organization_id: str
    ) -> Membership | None:
        raise SupabaseUnavailable("synthetic")


def client(membership: Membership | None, status: str = "active"):
    app = create_app(replace(settings(), visitors_read_enabled=True))
    app.extensions["koinon_auth_provider"] = AuthFixture()
    app.extensions["koinon_authorization"] = AuthorizationService(TenantFixture(membership, status))
    app.extensions["koinon_visitors"] = VisitorsService(VisitorsFixture(), RedisCache(None, "test"))
    return app.test_client()


def endpoint() -> str:
    return f"/api/v1/connect/organizations/{ORGANIZATION_ID}/visitors/month"


def test_endpoint_requires_a_valid_token():
    response = client(Membership(ORGANIZATION_ID, "user-a", "gestor", True)).get(endpoint())
    assert response.status_code == 401
    assert response.json == {"error": "unauthenticated"}


def test_endpoint_rejects_cross_tenant_and_suspended_organization():
    headers = {"Authorization": "Bearer valid"}
    cross_tenant = client(None).get(endpoint(), headers=headers)
    suspended = client(Membership(ORGANIZATION_ID, "user-a", "gestor", True), "suspended").get(
        endpoint(), headers=headers
    )
    assert cross_tenant.status_code == 403
    assert suspended.status_code == 403


def test_endpoint_sanitizes_authorization_dependency_failures():
    app = create_app(replace(settings(), visitors_read_enabled=True))
    app.extensions["koinon_auth_provider"] = AuthFixture()
    app.extensions["koinon_authorization"] = AuthorizationService(UnavailableTenantFixture(None))
    app.extensions["koinon_visitors"] = VisitorsService(VisitorsFixture(), RedisCache(None, "test"))
    response = app.test_client().get(endpoint(), headers={"Authorization": "Bearer valid"})
    assert response.status_code == 503
    assert response.json == {"error": "dependency_unavailable"}


def test_endpoint_returns_read_only_monthly_count_for_active_manager():
    response = client(Membership(ORGANIZATION_ID, "user-a", "gestor", True)).get(
        endpoint(), headers={"Authorization": "Bearer valid", "X-Request-ID": "visitor-test"}
    )
    assert response.status_code == 200
    assert response.json["organization_id"] == ORGANIZATION_ID
    assert response.json["visitors"] == 4
    assert response.headers["X-Request-ID"] == "visitor-test"
