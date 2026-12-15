from __future__ import annotations

import os
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation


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
    supabase_url: str | None = None
    supabase_publishable_key: str | None = None
    supabase_jwt_issuer: str | None = None
    supabase_jwt_audience: str = "authenticated"
    visitors_read_enabled: bool = False
    gemini_timeout_seconds: float = 15.0
    gemini_input_token_cost: Decimal | None = None
    gemini_output_token_cost: Decimal | None = None
    gemini_max_input_tokens: int = 12000
    gemini_max_output_tokens: int = 2048
    gemini_max_retries: int = 2
    firebase_auth_enabled: bool = False
    firebase_project_id: str | None = None
    identity_broker_database_url: str | None = None
    firebase_admin_enabled: bool = False
    firebase_admin_credentials_file: str | None = None
    firebase_session_max_age_seconds: int = 43200
    trusted_proxy_count: int = 0
    ai_connect_enabled: bool = False
    ai_telemetry_secret: str | None = None
    ai_price_table_json: str | None = None
    gemini_real_enabled: bool = False
    gemini_free_tier_confirmed: bool = False
    gemini_approved_models: tuple[str, ...] = ()
    public_forms_enabled: bool = False
    forms_database_url: str | None = None
    forms_ingress_token: str | None = None
    whatsapp_messaging_enabled: bool = False
    whatsapp_provider: str = "mock"
    whatsapp_database_url: str | None = None
    whatsapp_credential_key: str | None = None
    whatsapp_app_secret: str | None = None
    whatsapp_outbound_enabled: bool = False
    whatsapp_graph_api_version: str = "v27.0"
    # Provider-neutral connection layer (Foundation 01). Everything real is off by default.
    wa_connections_enabled: bool = False
    wa_connections_provider: str = "disabled"
    wa_mock_enabled: bool = False
    wa_cloud_enabled: bool = False
    whatsapp_verify_token: str | None = None
    evolution_enabled: bool = False
    evolution_commercial_enabled: bool = False
    evolution_single_send_enabled: bool = False
    evolution_campaigns_enabled: bool = False
    evolution_base_url: str | None = None
    evolution_api_key: str | None = None
    evolution_origin: str | None = None
    evolution_timeout_seconds: float = 10.0
    evolution_webhook_secret: str | None = None
    evolution_webhook_url: str | None = None
    # Communication Center (Foundation 02). Simulation is only ever honored in dev/test.
    wa_simulation_enabled: bool = False
    wa_idempotency_secret: str | None = None
    wa_idempotency_secret_previous: str | None = None

    @classmethod
    def from_environment(cls) -> Settings:
        environment = os.getenv("KOINON_ENV", "development").strip().lower()
        if environment not in {"development", "test", "staging", "production"}:
            raise RuntimeError("KOINON_ENV must be development, test, staging, or production")
        firebase_auth_enabled = os.getenv("FIREBASE_AUTH_ENABLED", "false").lower() == "true"
        firebase_project_id = _optional("FIREBASE_PROJECT_ID")
        if firebase_auth_enabled and not firebase_project_id:
            raise RuntimeError("FIREBASE_PROJECT_ID is required when Firebase Auth is enabled")
        session_max_age = int(os.getenv("KOINON_FIREBASE_SESSION_MAX_AGE_SECONDS", "43200"))
        if not 600 <= session_max_age <= 1_209_600:
            raise RuntimeError("KOINON_FIREBASE_SESSION_MAX_AGE_SECONDS is out of range")
        trusted_proxy_count = int(os.getenv("KOINON_TRUSTED_PROXY_COUNT", "0"))
        if not 0 <= trusted_proxy_count <= 5:
            raise RuntimeError("KOINON_TRUSTED_PROXY_COUNT is out of range")
        broker_dsn = _optional("KOINON_IDENTITY_BROKER_DATABASE_URL")
        if (broker_dsn and environment in {"staging", "production"}
                and not re.search(r"sslmode=verify-(full|ca)(?![A-Za-z-])", broker_dsn)):
            # The DSN carries a password: the server must be authenticated.
            raise RuntimeError("identity broker DSN requires sslmode=verify-full")
        forms_dsn = _optional("KOINON_FORMS_DATABASE_URL")
        if (forms_dsn and environment in {"staging", "production"}
                and not re.search(r"sslmode=verify-(full|ca)(?![A-Za-z-])", forms_dsn)):
            raise RuntimeError("forms gateway DSN requires sslmode=verify-full")
        forms_token = _optional("KOINON_FORMS_INGRESS_TOKEN")
        if forms_token and len(forms_token) < 32:
            raise RuntimeError("KOINON_FORMS_INGRESS_TOKEN must have at least 32 characters")
        whatsapp_dsn = _optional("KOINON_WHATSAPP_DATABASE_URL")
        if (whatsapp_dsn and environment in {"staging", "production"}
                and not re.search(r"sslmode=verify-(full|ca)(?![A-Za-z-])", whatsapp_dsn)):
            raise RuntimeError("whatsapp gateway DSN requires sslmode=verify-full")
        whatsapp_provider = os.getenv("KOINON_WHATSAPP_PROVIDER", "mock").strip().lower()
        if whatsapp_provider not in {"mock", "cloud"}:
            raise RuntimeError("KOINON_WHATSAPP_PROVIDER must be mock or cloud")
        connections_provider = os.getenv(
            "KOINON_WHATSAPP_CONNECTIONS_PROVIDER", "disabled").strip().lower()
        if connections_provider not in {"disabled", "mock", "evolution", "cloud"}:
            raise RuntimeError(
                "KOINON_WHATSAPP_CONNECTIONS_PROVIDER must be disabled, mock, evolution or cloud")
        evolution_timeout = float(os.getenv("KOINON_EVOLUTION_TIMEOUT_SECONDS", "10"))
        if not 0 < evolution_timeout <= 60:
            raise RuntimeError("KOINON_EVOLUTION_TIMEOUT_SECONDS is out of range")
        evolution_secret = _optional("KOINON_EVOLUTION_WEBHOOK_SECRET")
        if evolution_secret and len(evolution_secret) < 32:
            raise RuntimeError("KOINON_EVOLUTION_WEBHOOK_SECRET must have at least 32 characters")
        idempotency_secret = _optional("KOINON_WHATSAPP_IDEMPOTENCY_SECRET")
        idempotency_previous = _optional("KOINON_WHATSAPP_IDEMPOTENCY_SECRET_PREVIOUS")
        for secret in (idempotency_secret, idempotency_previous):
            if secret and len(secret) < 32:
                raise RuntimeError("WhatsApp idempotency secrets must have at least 32 characters")
        # Real Evolution and Mock/simulation must never coexist in one runtime: a UI or wiring
        # mistake must not expose synthetic sends beside a real provider.
        evolution_enabled = os.getenv("KOINON_EVOLUTION_ENABLED", "false").lower() == "true"
        mock_enabled = os.getenv("KOINON_WHATSAPP_MOCK_ENABLED", "false").lower() == "true"
        simulation_requested = os.getenv(
            "KOINON_WHATSAPP_SIMULATION_ENABLED", "false").lower() == "true"
        if evolution_enabled and (mock_enabled or simulation_requested):
            raise RuntimeError("Evolution cannot run with Mock or simulation enabled")
        # Never honored outside development and test, whatever the variable says.
        simulation = simulation_requested and environment in {"development", "test"}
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
            supabase_url=_optional("SUPABASE_URL"),
            supabase_publishable_key=_optional("SUPABASE_PUBLISHABLE_KEY"),
            supabase_jwt_issuer=_optional("SUPABASE_JWT_ISSUER"),
            supabase_jwt_audience=os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated").strip(),
            visitors_read_enabled=os.getenv("KOINON_VISITORS_READ_ENABLED", "false").lower()
            == "true",
            gemini_timeout_seconds=float(os.getenv("GEMINI_TIMEOUT_SECONDS", "15")),
            gemini_max_input_tokens=int(os.getenv("GEMINI_MAX_INPUT_TOKENS", "12000")),
            gemini_max_output_tokens=int(os.getenv("GEMINI_MAX_OUTPUT_TOKENS", "2048")),
            gemini_max_retries=int(os.getenv("GEMINI_MAX_RETRIES", "2")),
            gemini_input_token_cost=_decimal_optional("GEMINI_INPUT_TOKEN_COST"),
            gemini_output_token_cost=_decimal_optional("GEMINI_OUTPUT_TOKEN_COST"),
            firebase_auth_enabled=firebase_auth_enabled,
            firebase_project_id=firebase_project_id,
            identity_broker_database_url=broker_dsn,
            firebase_admin_enabled=os.getenv("KOINON_FIREBASE_ADMIN_ENABLED", "false").lower()
            == "true",
            firebase_admin_credentials_file=_optional("FIREBASE_ADMIN_CREDENTIALS_FILE"),
            firebase_session_max_age_seconds=session_max_age,
            trusted_proxy_count=trusted_proxy_count,
            ai_connect_enabled=os.getenv("KOINON_AI_CONNECT_ENABLED", "false").lower() == "true",
            ai_telemetry_secret=_optional("KOINON_AI_TELEMETRY_SECRET"),
            ai_price_table_json=_optional("KOINON_AI_PRICE_TABLE_JSON"),
            gemini_real_enabled=os.getenv("KOINON_GEMINI_REAL_ENABLED", "false").lower()
            == "true",
            gemini_free_tier_confirmed=os.getenv(
                "KOINON_GEMINI_FREE_TIER_CONFIRMED", "false"
            ).lower() == "true",
            gemini_approved_models=tuple(model.strip() for model in os.getenv(
                "KOINON_GEMINI_APPROVED_MODELS", ""
            ).split(",") if model.strip()),
            public_forms_enabled=os.getenv("KOINON_PUBLIC_FORMS_ENABLED", "false").lower()
            == "true",
            forms_database_url=forms_dsn,
            forms_ingress_token=forms_token,
            whatsapp_messaging_enabled=os.getenv(
                "KOINON_WHATSAPP_MESSAGING_ENABLED", "false").lower() == "true",
            whatsapp_provider=whatsapp_provider,
            whatsapp_database_url=whatsapp_dsn,
            whatsapp_credential_key=_optional("KOINON_WHATSAPP_CREDENTIAL_KEY"),
            whatsapp_app_secret=_optional("WHATSAPP_APP_SECRET"),
            whatsapp_outbound_enabled=os.getenv(
                "WHATSAPP_OUTBOUND_ENABLED", "false").lower() == "true",
            whatsapp_graph_api_version=os.getenv("WHATSAPP_GRAPH_API_VERSION", "v27.0").strip(),
            wa_connections_enabled=os.getenv(
                "KOINON_WHATSAPP_CONNECTIONS_ENABLED", "false").lower() == "true",
            wa_connections_provider=connections_provider,
            wa_mock_enabled=mock_enabled,
            wa_cloud_enabled=os.getenv("KOINON_WHATSAPP_CLOUD_ENABLED", "false").lower() == "true",
            whatsapp_verify_token=_optional("WHATSAPP_WEBHOOK_VERIFY_TOKEN"),
            evolution_enabled=evolution_enabled,
            evolution_commercial_enabled=os.getenv(
                "KOINON_EVOLUTION_COMMERCIAL_ENABLED", "false").lower() == "true",
            evolution_single_send_enabled=os.getenv(
                "KOINON_EVOLUTION_SINGLE_SEND_ENABLED", "false").lower() == "true",
            evolution_campaigns_enabled=os.getenv(
                "KOINON_EVOLUTION_CAMPAIGNS_ENABLED", "false").lower() == "true",
            evolution_base_url=_optional("KOINON_EVOLUTION_BASE_URL"),
            evolution_api_key=_optional("KOINON_EVOLUTION_API_KEY"),
            evolution_origin=_optional("KOINON_EVOLUTION_ORIGIN"),
            evolution_timeout_seconds=evolution_timeout,
            evolution_webhook_secret=evolution_secret,
            evolution_webhook_url=_optional("KOINON_EVOLUTION_WEBHOOK_URL"),
            wa_simulation_enabled=simulation,
            wa_idempotency_secret=idempotency_secret,
            wa_idempotency_secret_previous=idempotency_previous,
        )


def _decimal_optional(name: str) -> Decimal | None:
    value = _optional(name)
    if value is None:
        return None
    try:
        parsed = Decimal(value)
    except InvalidOperation as error:
        raise RuntimeError(f"{name} must be numeric") from error
    if not parsed.is_finite() or parsed < 0:
        raise RuntimeError(f"{name} must not be negative")
    return parsed
