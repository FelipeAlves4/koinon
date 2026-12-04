from __future__ import annotations

import os
from dataclasses import dataclass


def _optional(name: str) -> str | None:
    value = os.getenv(name, "").strip()
    return value or None


def _origins(value: str | None, environment: str) -> tuple[str, ...]:
    if not value:
        if environment == "production":
            raise RuntimeError("KOINON_CORS_ALLOWED_ORIGINS is required in production")
        return ("http://localhost:3000",)
    origins = tuple(origin.strip().rstrip("/") for origin in value.split(",") if origin.strip())
    if not origins or "*" in origins:
        raise RuntimeError("CORS origins must be explicit")
    return origins


@dataclass(frozen=True, slots=True)
class Settings:
    environment: str
    testing: bool
    log_level: str
    cors_allowed_origins: tuple[str, ...]
    redis_url: str | None
    cache_namespace: str
    celery_broker_url: str | None
    celery_result_backend: str | None
    gemini_api_key: str | None
    gemini_model: str

    @classmethod
    def from_environment(cls) -> Settings:
        environment = os.getenv("KOINON_ENV", "development").strip().lower()
        if environment not in {"development", "test", "staging", "production"}:
            raise RuntimeError("KOINON_ENV must be development, test, staging, or production")
        return cls(
            environment=environment,
            testing=environment == "test",
            log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
            cors_allowed_origins=_origins(_optional("KOINON_CORS_ALLOWED_ORIGINS"), environment),
            redis_url=_optional("REDIS_URL"),
            cache_namespace=f"koinon:{environment}",
            celery_broker_url=_optional("CELERY_BROKER_URL"),
            celery_result_backend=_optional("CELERY_RESULT_BACKEND"),
            gemini_api_key=_optional("GEMINI_API_KEY"),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        )
