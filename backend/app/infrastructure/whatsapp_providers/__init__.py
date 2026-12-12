"""Provider selection. Fails closed: anything not deliberately enabled is disabled."""
from __future__ import annotations

from app.config import Settings
from app.domain.whatsapp_provider import (
    ProviderConfigurationError,
    ProviderDisabled,
    WhatsAppProvider,
)
from app.infrastructure.whatsapp import CloudWhatsAppProvider, CredentialCipher
from app.infrastructure.whatsapp_providers.cloud import CloudBinding, CloudChannelProvider
from app.infrastructure.whatsapp_providers.evolution import EvolutionProvider, HttpTransport
from app.infrastructure.whatsapp_providers.mock import MOCK_ENVIRONMENTS, MockWhatsAppProvider
from app.infrastructure.whatsapp_providers.mock_persistent import (
    MockStateStore,
    PersistentMockProvider,
)


def build_provider(settings: Settings, transport: HttpTransport | None = None,
                   mock_state: MockStateStore | None = None,
                   cloud_binding: CloudBinding | None = None) -> WhatsAppProvider:
    if not settings.wa_connections_enabled or settings.wa_connections_provider == "disabled":
        raise ProviderDisabled()
    if settings.wa_connections_provider == "mock":
        if not settings.wa_mock_enabled or settings.environment not in MOCK_ENVIRONMENTS:
            raise ProviderDisabled("mock_not_enabled")
        if mock_state is not None:
            return PersistentMockProvider(settings.environment, mock_state)
        return MockWhatsAppProvider(settings.environment)
    if settings.wa_connections_provider == "cloud":
        # Official API: off unless deliberately enabled; never a fallback for another provider.
        if not settings.wa_cloud_enabled:
            raise ProviderDisabled("cloud_not_enabled")
        if not (settings.whatsapp_credential_key and settings.whatsapp_app_secret
                and cloud_binding is not None):
            raise ProviderConfigurationError("cloud_incomplete_configuration")
        try:
            cipher = CredentialCipher(settings.whatsapp_credential_key)
            client = CloudWhatsAppProvider(settings.whatsapp_graph_api_version)
        except ValueError:
            raise ProviderConfigurationError("cloud_incomplete_configuration") from None
        return CloudChannelProvider(client, cipher, cloud_binding)
    # evolution
    if not settings.evolution_enabled:
        raise ProviderDisabled("evolution_not_enabled")
    if not (settings.evolution_base_url and settings.evolution_api_key
            and settings.evolution_origin):
        raise ProviderConfigurationError("evolution_incomplete_configuration")
    return EvolutionProvider(
        settings.evolution_base_url, settings.evolution_api_key, settings.evolution_origin,
        settings.evolution_timeout_seconds, transport,
        require_https_for_public=settings.environment in {"staging", "production"})
