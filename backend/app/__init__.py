from __future__ import annotations

from flask import Flask
from flask_cors import CORS

from app.application.ai_gateway import MonthlyVisitorsTool, TenantCountTool, ToolRegistry
from app.application.ai_telemetry import PriceTable
from app.application.authorization import AuthorizationService
from app.application.identity import IdentityService
from app.application.visitors import VisitorsService
from app.config import Settings
from app.infrastructure.ai_telemetry import SupabaseAiUsageSink
from app.infrastructure.auth import (
    FirebaseAuthProvider,
    FirebaseIdTokenValidator,
    SupabaseAuthProvider,
    SupabaseJwtValidator,
    UnconfiguredAuthProvider,
)
from app.infrastructure.cache import RedisCache
from app.infrastructure.health import DependencyHealthService
from app.infrastructure.identity import (
    PostgresIdentityRegistry,
    UnavailableFirebaseAccountAdmin,
)
from app.infrastructure.llm import ConnectMockProvider, GeminiFreeTierPolicy, GeminiProvider
from app.infrastructure.supabase import (
    SupabaseRestClient,
    SupabaseTenantRepository,
    SupabaseVisitorsRepository,
)
from app.presentation.connect import connect_blueprint
from app.presentation.errors import register_error_handlers
from app.presentation.health import health_blueprint
from app.presentation.identity import identity_blueprint
from app.presentation.identity_cli import identity_cli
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
        methods=["GET", "POST", "OPTIONS"],
        supports_credentials=False,
        max_age=600,
    )
    register_request_context(app)
    register_error_handlers(app)

    cache = RedisCache(configured_settings.redis_url, configured_settings.cache_namespace)
    app.extensions["koinon_auth_provider"] = UnconfiguredAuthProvider()
    firebase_validator: FirebaseIdTokenValidator | None = None
    if configured_settings.firebase_auth_enabled and configured_settings.firebase_project_id:
        firebase_validator = FirebaseIdTokenValidator(configured_settings.firebase_project_id)
        app.extensions["koinon_firebase_auth_provider"] = FirebaseAuthProvider(
            firebase_validator
        )
    if configured_settings.supabase_url and configured_settings.supabase_publishable_key:
        issuer = (
            configured_settings.supabase_jwt_issuer
            or f"{configured_settings.supabase_url.rstrip('/')}/auth/v1"
        )
        validator = SupabaseJwtValidator(
            issuer=issuer,
            audience=configured_settings.supabase_jwt_audience,
            jwks_url=f"{issuer}/.well-known/jwks.json",
        )
        rest = SupabaseRestClient(
            configured_settings.supabase_url, configured_settings.supabase_publishable_key
        )
        app.extensions["koinon_auth_provider"] = SupabaseAuthProvider(validator)
        # AUTH-01B.2: wired only with Firebase enabled and a broker login. The
        # Firebase Admin adapter stays fail-closed until AUTH-01C.
        if firebase_validator is not None and configured_settings.identity_broker_database_url:
            app.extensions["koinon_identity_service"] = IdentityService(
                PostgresIdentityRegistry(configured_settings.identity_broker_database_url),
                UnavailableFirebaseAccountAdmin(),
                firebase_validator,
                validator,
            )
        app.extensions["koinon_authorization"] = AuthorizationService(
            SupabaseTenantRepository(rest)
        )
        app.extensions["koinon_visitors"] = VisitorsService(SupabaseVisitorsRepository(rest), cache)
        app.extensions["koinon_tool_registry"] = ToolRegistry([
            MonthlyVisitorsTool(app.extensions["koinon_visitors"]),
            *(TenantCountTool(name, rest) for name in (
                "get_pending_followups", "get_overdue_tasks", "get_organization_metrics")),
        ])
        if configured_settings.ai_telemetry_secret:
            app.extensions["koinon_ai_usage_sink"] = SupabaseAiUsageSink(
                rest, configured_settings.ai_telemetry_secret)
    app.extensions["koinon_ai_prices"] = PriceTable.from_json(
        configured_settings.ai_price_table_json)
    if configured_settings.gemini_real_enabled:
        approved = frozenset(configured_settings.gemini_approved_models)
        if (not configured_settings.gemini_free_tier_confirmed
                or not configured_settings.gemini_api_key
                or not approved
                or configured_settings.gemini_model not in approved
                or any(model not in {"gemini-2.5-flash", "gemini-2.5-flash-lite"}
                       for model in approved)):
            raise RuntimeError("Gemini real use requires confirmed free tier and approved models")
        app.extensions["koinon_ai_provider"] = GeminiProvider(
            api_key=configured_settings.gemini_api_key,
            default_model=configured_settings.gemini_model,
            timeout_seconds=configured_settings.gemini_timeout_seconds,
            max_output_tokens=configured_settings.gemini_max_output_tokens,
            max_retries=0,
            free_tier_policy=GeminiFreeTierPolicy(requests_per_minute=2, max_concurrency=1),
            approved_models=approved,
        )
    else:
        app.extensions["koinon_ai_provider"] = ConnectMockProvider()
    health = DependencyHealthService(
        cache=cache,
        broker_url=configured_settings.celery_broker_url,
    )
    app.extensions["koinon_settings"] = configured_settings
    app.extensions["koinon_health"] = health
    app.register_blueprint(health_blueprint)
    app.register_blueprint(status_blueprint, url_prefix="/api/v1")
    app.register_blueprint(connect_blueprint, url_prefix="/api/v1")
    app.register_blueprint(identity_blueprint, url_prefix="/api/v1")
    app.cli.add_command(identity_cli)
    return app
