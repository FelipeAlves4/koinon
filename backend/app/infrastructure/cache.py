from __future__ import annotations

import logging
from typing import Any, cast

import redis

logger = logging.getLogger("koinon.cache")


class RedisCache:
    """Best-effort cache. Authorization and durable state must not depend on it."""

    def __init__(self, redis_url: str | None, namespace: str) -> None:
        self._redis_url = redis_url
        self._namespace = namespace
        # redis-py currently exposes incomplete generic stubs for the sync client.
        self._client: Any | None = None

    @property
    def configured(self) -> bool:
        return self._redis_url is not None

    def organization_namespace(self, organization_id: str) -> str:
        return f"{self._namespace}:org:{organization_id}"

    def key(self, name: str, organization_id: str | None = None) -> str:
        prefix = (
            self.organization_namespace(organization_id) if organization_id else self._namespace
        )
        return f"{prefix}:{name}"

    def _connection(self) -> Any | None:
        if not self._redis_url:
            return None
        if self._client is None:
            self._client = redis.from_url(
                self._redis_url,
                decode_responses=True,
                socket_connect_timeout=1,
                socket_timeout=1,
            )
        return self._client

    def healthy(self) -> bool:
        client = self._connection()
        if client is None:
            return True
        try:
            return bool(client.ping())
        except redis.RedisError:
            logger.warning("redis_unavailable")
            return False

    def get(self, name: str, organization_id: str | None = None) -> str | None:
        client = self._connection()
        if client is None:
            return None
        try:
            return cast(str | None, client.get(self.key(name, organization_id)))
        except redis.RedisError:
            logger.warning("redis_get_failed")
            return None

    def set(
        self, name: str, value: str, ttl_seconds: int, organization_id: str | None = None
    ) -> bool:
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be positive")
        client = self._connection()
        if client is None:
            return False
        try:
            return bool(client.set(self.key(name, organization_id), value, ex=ttl_seconds))
        except redis.RedisError:
            logger.warning("redis_set_failed")
            return False
