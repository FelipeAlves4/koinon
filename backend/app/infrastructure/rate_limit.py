"""Fixed-window rate limit for identity operations. Fails closed."""

from __future__ import annotations

import hashlib
import threading
import time
from typing import Any

import redis

from app.application.identity import IdentityDependencyUnavailable


class RateLimiter:
    def __init__(self, redis_url: str | None, namespace: str, *, allow_memory: bool) -> None:
        self._namespace = namespace
        self._allow_memory = allow_memory
        self._client: Any | None = (
            redis.from_url(redis_url, socket_connect_timeout=1, socket_timeout=1)
            if redis_url else None
        )
        self._memory: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()

    def allow(self, scope: str, value: str, limit: int, window_seconds: int) -> bool:
        # Addresses and subjects are only kept as digests.
        digest = hashlib.sha256(value.encode("utf-8")).hexdigest()
        key = f"{self._namespace}:ratelimit:{scope}:{digest}"
        if self._client is not None:
            try:
                pipeline = self._client.pipeline()
                pipeline.set(key, 0, ex=window_seconds, nx=True)
                pipeline.incr(key)
                count = int(pipeline.execute()[1])
            except redis.RedisError as error:
                raise IdentityDependencyUnavailable("rate limiter is unavailable") from error
            return count <= limit
        if not self._allow_memory:
            raise IdentityDependencyUnavailable("rate limiter requires Redis")
        now = time.monotonic()
        with self._lock:
            count, expires = self._memory.get(key, (0, now + window_seconds))
            if expires <= now:
                count, expires = 0, now + window_seconds
            if len(self._memory) > 10_000:
                self._memory = {k: v for k, v in self._memory.items() if v[1] > now}
            self._memory[key] = (count + 1, expires)
        return count + 1 <= limit
