from __future__ import annotations

from dataclasses import dataclass

from app.infrastructure.cache import RedisCache


@dataclass(frozen=True, slots=True)
class DependencyStatus:
    configured: bool
    healthy: bool | None

    def public(self) -> dict[str, bool | str]:
        if not self.configured:
            return {"status": "not_configured"}
        return {"status": "healthy" if self.healthy else "unavailable"}


class DependencyHealthService:
    def __init__(self, cache: RedisCache, broker_url: str | None) -> None:
        self._cache = cache
        self._broker_url = broker_url

    def readiness(self) -> dict[str, object]:
        redis_status = DependencyStatus(self._cache.configured, self._cache.healthy())
        broker_status = DependencyStatus(bool(self._broker_url), self._broker_healthy())
        dependencies = {"redis": redis_status.public(), "rabbitmq": broker_status.public()}
        configured = (redis_status, broker_status)
        healthy = all(not item.configured or item.healthy for item in configured)
        return {"status": "ready" if healthy else "not_ready", "dependencies": dependencies}

    def _broker_healthy(self) -> bool | None:
        if not self._broker_url:
            return None
        try:
            from kombu import Connection  # type: ignore[attr-defined]

            with Connection(self._broker_url, connect_timeout=1) as connection:  # type: ignore[no-untyped-call]
                connection.ensure_connection(max_retries=0)
            return True
        except Exception:  # Broker details remain internal.
            return False
