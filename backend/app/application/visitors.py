from __future__ import annotations

import json
from datetime import UTC, datetime

from app.domain.auth import TenantContext
from app.domain.visitors import MonthlyVisitors, VisitorsRepository
from app.infrastructure.cache import RedisCache


class VisitorsService:
    def __init__(self, repository: VisitorsRepository, cache: RedisCache) -> None:
        self._repository = repository
        self._cache = cache

    def current_month(self, token: str, context: TenantContext) -> MonthlyVisitors:
        now = datetime.now(UTC).date()
        month_start = now.replace(day=1)
        month_end = (
            month_start.replace(year=month_start.year + 1, month=1)
            if month_start.month == 12
            else month_start.replace(month=month_start.month + 1)
        )
        key = f"visitors:{month_start.isoformat()}"
        cached = self._cache.get(key, organization_id=context.organization_id)
        if cached:
            try:
                parsed = json.loads(cached)
                if isinstance(parsed, dict) and isinstance(parsed.get("count"), int):
                    return MonthlyVisitors(context.organization_id, month_start, parsed["count"])
            except json.JSONDecodeError:
                pass
        result = self._repository.count_new_visitors(
            token, context.organization_id, month_start, month_end
        )
        self._cache.set(
            key,
            json.dumps({"count": result.count}),
            ttl_seconds=60,
            organization_id=context.organization_id,
        )
        return result
