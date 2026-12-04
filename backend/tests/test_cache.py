from __future__ import annotations

from app.infrastructure.cache import RedisCache


def test_organization_cache_keys_are_namespaced():
    cache = RedisCache(None, "koinon:test")
    assert cache.key("profile", "org-a") == "koinon:test:org:org-a:profile"
    assert cache.get("profile", "org-a") is None
    assert cache.set("profile", "value", 30, "org-a") is False
