from __future__ import annotations

from datetime import date

from app.application.visitors import VisitorsService
from app.domain.auth import AuthenticatedPrincipal, TenantContext
from app.domain.visitors import MonthlyVisitors
from app.infrastructure.cache import RedisCache


class VisitorsFixture:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def count_new_visitors(
        self, token: str, organization_id: str, month_start: date, month_end: date
    ) -> MonthlyVisitors:
        assert token == "token"
        self.calls.append(organization_id)
        return MonthlyVisitors(organization_id, month_start, 7 if organization_id == "org-a" else 2)


class MemoryRedis:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def set(self, key: str, value: str, ex: int) -> bool:
        self.values[key] = value
        return True


def test_cache_is_not_shared_between_organizations():
    repository = VisitorsFixture()
    cache = RedisCache("redis://synthetic", "koinon:test")
    cache._client = MemoryRedis()
    service = VisitorsService(repository, cache)
    context_a = TenantContext("org-a", AuthenticatedPrincipal("user-a"), "gestor")
    context_b = TenantContext("org-b", AuthenticatedPrincipal("user-b"), "gestor")
    assert service.current_month("token", context_a).count == 7
    assert service.current_month("token", context_b).count == 2
    assert service.current_month("token", context_a).count == 7
    assert repository.calls == ["org-a", "org-b"]
