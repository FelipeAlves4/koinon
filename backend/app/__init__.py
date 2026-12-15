from __future__ import annotations

import logging
from datetime import timedelta

from flask import Flask
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix

from app.application.ai_gateway import MonthlyVisitorsTool, TenantCountTool, ToolRegistry
from app.application.ai_telemetry import PriceTable
from app.application.authorization import AuthorizationService
from app.application.identity import IdentityService
from app.application.visitors import VisitorsService
from app.config import Settings
from app.infrastructure.ai_telemetry import SupabaseAiUsageSink
from app.infrastructure.auth import (
    FirebaseIdTokenValidator,
    FirebaseTenantAuthProvider,
    IssuerRoutingAuthProvider,
    SupabaseAuthProvider,
    SupabaseJwtValidator,
    UnconfiguredAuthProvider,
)
from app.infrastructure.cache import RedisCache
from app.infrastructure.firebase_admin_adapter import FirebaseAdminAccountAdmin
from app.infrastructure.health import DependencyHealthService
from app.infrastructure.identity import (
    PostgresIdentityRegistry,
    UnavailableFirebaseAccountAdmin,
)
from app.infrastructure.llm import ConnectMockProvider, GeminiFreeTierPolicy, GeminiProvider
from app.infrastructure.rate_limit import RateLimiter
from app.infrastructure.signup import PostgresSignupGateway
from app.infrastructure.supabase import (
    SupabaseRestClient,
    SupabaseTenantRepository,
    SupabaseVisitorsRepository,
)
from app.infrastructure.whatsapp import PostgresWhatsAppStore
from app.presentation.connect import connect_blueprint
from app.presentation.errors import register_error_handlers
from app.presentation.health import health_blueprint
from app.presentation.identity import identity_blueprint
from app.presentation.identity_cli import identity_cli
from app.presentation.signup import signup_blueprint
from app.presentation.status import status_blueprint
from app.presentation.whatsapp import whatsapp_blueprint, whatsapp_cli
from app.presentation.whatsapp_channels import channels_blueprint, channels_cli
from app.shared.observability import configure_logging, register_request_context


def _firebase_account_admin(
    settings: Settings,
) -> FirebaseAdminAccountAdmin | UnavailableFirebaseAccountAdmin:
    path, project_id = settings.firebase_admin_credentials_file, settings.firebase_project_id
    if settings.firebase_admin_enabled and path and project_id:
        try:
            return FirebaseAdminAccountAdmin.from_credentials_file(path, project_id)
        except (OSError, ValueError):
            # No details: the message could quote credential content.
            logging.getLogger("koinon.audit").error("firebase_admin_configuration_invalid")
    return UnavailableFirebaseAccountAdmin()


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
        # Wired only with Firebase enabled and a broker login. Without a valid
        # Admin credential every Firebase flow still fails closed.
        if firebase_validator is not None and configured_settings.identity_broker_database_url:
            identity_service = IdentityService(
                PostgresIdentityRegistry(configured_settings.identity_broker_database_url),
                _firebase_account_admin(configured_settings),
                firebase_validator,
                validator,
                session_max_age=timedelta(
                    seconds=configured_settings.firebase_session_max_age_seconds),
            )
            app.extensions["koinon_identity_service"] = identity_service
            app.extensions["koinon_auth_provider"] = IssuerRoutingAuthProvider(
                SupabaseAuthProvider(validator),
                firebase_validator.issuer,
                FirebaseTenantAuthProvider(
                    firebase_validator,
                    identity_service.verify_session,
                    lambda token: rest.rpc("current_identity_id", {}, token),
                ),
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
    app.extensions["koinon_rate_limiter"] = RateLimiter(
        configured_settings.redis_url, configured_settings.cache_namespace,
        allow_memory=configured_settings.environment in {"development", "test"},
    )
    if configured_settings.trusted_proxy_count:
        app.wsgi_app = ProxyFix(  # type: ignore[method-assign]
            app.wsgi_app, x_for=configured_settings.trusted_proxy_count,
            x_proto=0, x_host=0, x_port=0, x_prefix=0)
    if (configured_settings.public_forms_enabled and configured_settings.forms_database_url
            and configured_settings.forms_ingress_token):
        app.extensions["koinon_signup_gateway"] = PostgresSignupGateway(
            configured_settings.forms_database_url)
        app.extensions["koinon_signup_token"] = configured_settings.forms_ingress_token
    if (configured_settings.whatsapp_messaging_enabled
            and configured_settings.whatsapp_database_url
            and configured_settings.whatsapp_app_secret):
        app.extensions["koinon_whatsapp_store"] = PostgresWhatsAppStore(
            configured_settings.whatsapp_database_url)
        app.extensions["koinon_whatsapp_app_secret"] = configured_settings.whatsapp_app_secret
    _wire_channels(app, configured_settings)
    app.register_blueprint(whatsapp_blueprint, url_prefix="/api/v1")
    app.register_blueprint(channels_blueprint, url_prefix="/api/v1")
    app.cli.add_command(channels_cli)
    app.cli.add_command(whatsapp_cli)
    app.register_blueprint(signup_blueprint, url_prefix="/api/v1")
    app.register_blueprint(health_blueprint)
    app.register_blueprint(status_blueprint, url_prefix="/api/v1")
    app.register_blueprint(connect_blueprint, url_prefix="/api/v1")
    app.register_blueprint(identity_blueprint, url_prefix="/api/v1")
    app.cli.add_command(identity_cli)
    return app


def _wire_channels(app: Flask, settings: Settings) -> None:
    """Communication Center. Absent (routes answer 404) unless explicitly enabled and fully
    configured; a misconfigured provider answers 503 per request and never affects other
    modules. Real Evolution traffic additionally needs its own flags in build_provider."""
    if not (settings.wa_connections_enabled and settings.whatsapp_database_url):
        return
    from app.application.whatsapp_channels import ChannelService
    from app.infrastructure.whatsapp_channels import (
        PostgresChannelStore,
        PostgresCloudBinding,
        PostgresMockState,
        PostgresRecipientPolicy,
    )
    from app.infrastructure.whatsapp_providers import ChannelProviderResolver

    mock_state = PostgresMockState(settings.whatsapp_database_url)
    cloud_binding = PostgresCloudBinding(settings.whatsapp_database_url)
    channel_store = PostgresChannelStore(settings.whatsapp_database_url)
    provider_resolver = ChannelProviderResolver(
        settings, mock_state=mock_state, cloud_binding=cloud_binding,
        evolution_pilot_authorized=channel_store.evolution_pilot_authorized)
    secrets = tuple(s for s in (settings.wa_idempotency_secret,
                                settings.wa_idempotency_secret_previous) if s)
    app.extensions["koinon_channel_service"] = ChannelService(
        provider_resolver,
        channel_store,
        PostgresRecipientPolicy(settings.whatsapp_database_url),
        templates=cloud_binding,
        fingerprint_secrets=secrets,
        simulation_enabled=settings.wa_simulation_enabled,
        webhook_url=settings.evolution_webhook_url,
        webhook_secret=settings.evolution_webhook_secret,
        evolution_single_send_enabled=settings.evolution_single_send_enabled,
    )
