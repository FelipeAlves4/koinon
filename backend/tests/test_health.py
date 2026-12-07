from __future__ import annotations

from app import create_app
from app.celery_app import celery
from app.config import Settings


def settings() -> Settings:
    return Settings(
        environment="test",
        testing=True,
        log_level="INFO",
        cors_allowed_origins=("http://localhost:3000",),
        redis_url=None,
        cache_namespace="koinon:test",
        celery_broker_url=None,
        celery_result_backend=None,
        gemini_api_key=None,
        gemini_model="gemini-2.5-flash",
    )


def test_liveness_and_status_are_public_and_correlated():
    client = create_app(settings()).test_client()
    response = client.get("/health/live", headers={"X-Request-ID": "test-request"})
    assert response.status_code == 200
    assert response.json == {"status": "live"}
    assert response.headers["X-Request-ID"] == "test-request"
    assert response.headers["X-Correlation-ID"] == "test-request"
    assert client.get("/api/v1/status").json == {
        "environment": "test",
        "service": "koinon-api",
        "status": "ok",
    }


def test_readiness_does_not_expose_unconfigured_connection_details():
    response = create_app(settings()).test_client().get("/health/ready")
    assert response.status_code == 200
    assert response.json == {
        "dependencies": {
            "rabbitmq": {"status": "not_configured"},
            "redis": {"status": "not_configured"},
        },
        "status": "ready",
    }


def test_celery_result_retention_is_bounded():
    assert celery.conf.result_expires == 86400
