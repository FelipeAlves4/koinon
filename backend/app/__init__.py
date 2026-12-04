from __future__ import annotations

from flask import Flask
from flask_cors import CORS

from app.config import Settings
from app.infrastructure.cache import RedisCache
from app.infrastructure.health import DependencyHealthService
from app.presentation.errors import register_error_handlers
from app.presentation.health import health_blueprint
from app.presentation.status import status_blueprint
from app.shared.observability import configure_logging, register_request_context


def create_app(settings: Settings | None = None) -> Flask:
    """Create the HTTP application without connecting to optional infrastructure."""
    configured_settings = settings or Settings.from_environment()
    configure_logging(configured_settings.log_level)

    app = Flask(__name__)
    app.config.update(
        ENVIRONMENT=configured_settings.environment,
        TESTING=configured_settings.testing,
        JSON_SORT_KEYS=False,
    )
    CORS(
        app,
        origins=list(configured_settings.cors_allowed_origins),
        methods=["GET", "OPTIONS"],
        supports_credentials=False,
        max_age=600,
    )
    register_request_context(app)
    register_error_handlers(app)

    cache = RedisCache(configured_settings.redis_url, configured_settings.cache_namespace)
    health = DependencyHealthService(
        cache=cache,
        broker_url=configured_settings.celery_broker_url,
    )
    app.extensions["koinon_settings"] = configured_settings
    app.extensions["koinon_health"] = health
    app.register_blueprint(health_blueprint)
    app.register_blueprint(status_blueprint, url_prefix="/api/v1")
    return app
