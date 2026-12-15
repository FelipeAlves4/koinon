"""Provider selection. Fails closed: anything not deliberately enabled is disabled."""
from __future__ import annotations

from collections.abc import Callable

from app.config import Settings
from app.domain.whatsapp_provider import (
    ProviderConfigurationError,
    ProviderDisabled,
    ProviderError,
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


def build_provider(settings: Settings, provider_name: str,
                   transport: HttpTransport | None = None,
                   mock_state: MockStateStore | None = None,
                   cloud_binding: CloudBinding | None = None) -> WhatsAppProvider:
    """Build exactly the requested provider; never infer a tenant's provider from env."""
    if not settings.wa_connections_enabled:
        raise ProviderDisabled()
    if provider_name == "mock":
        if not settings.wa_mock_enabled or settings.environment not in MOCK_ENVIRONMENTS:
            raise ProviderDisabled("mock_not_enabled")
        if mock_state is not None:
            return PersistentMockProvider(settings.environment, mock_state)
        return MockWhatsAppProvider(settings.environment)
    if provider_name == "cloud":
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
    if provider_name != "evolution":
        raise ProviderDisabled("unsupported_provider")
    if not settings.evolution_enabled:
        raise ProviderDisabled("evolution_not_enabled")
    if (settings.environment in {"staging", "production"}
            and not settings.evolution_commercial_enabled):
        raise ProviderDisabled("evolution_commercial_not_enabled")
    if not (settings.evolution_base_url and settings.evolution_api_key
            and settings.evolution_origin and settings.evolution_webhook_url):
        raise ProviderConfigurationError("evolution_incomplete_configuration")
    return EvolutionProvider(
        settings.evolution_base_url, settings.evolution_api_key, settings.evolution_origin,
        settings.evolution_timeout_seconds, transport,
        require_https_for_public=settings.environment in {"staging", "production"})


class ChannelProviderResolver:
    """Resolve a provider by the channel's persisted provider and authorized tenant context."""

    def __init__(self, settings: Settings, *,
                 mock_state: MockStateStore | None = None,
                 cloud_binding: CloudBinding | None = None,
                 transport: HttpTransport | None = None,
                 evolution_pilot_authorized: Callable[[str], bool] | None = None) -> None:
        self._settings = settings
        self._mock_state = mock_state
        self._cloud_binding = cloud_binding
        self._transport = transport
        self._evolution_pilot_authorized = evolution_pilot_authorized

    def resolve(self, provider_name: str) -> WhatsAppProvider:
        return build_provider(self._settings, provider_name, self._transport,
                              self._mock_state, self._cloud_binding)

    def enabled(self, provider_name: str) -> bool:
        """Return config readiness without making a provider network request."""
        try:
            self.resolve(provider_name)
            return True
        except (ProviderDisabled, ProviderConfigurationError):
            return False

    def available_for(self, organization_id: str) -> list[str]:
        """Expose only providers configured for this organization, without credentials."""
        result: list[str] = []
        for name in ("cloud", "evolution", "mock"):
            if name == "evolution" and self._settings.environment in {"staging", "production"}:
                # The audited pilot record is the organization boundary. Missing DB access,
                # a missing callback, revoked authorization, and expiry all fail closed.
                if (self._evolution_pilot_authorized is None
                        or not self._evolution_pilot_authorized(organization_id)):
                    continue
            if not self.enabled(name):
                continue
            try:
                provider = self.resolve(name)
                resolve = getattr(provider, "resolve_external_id", None)
                if resolve is not None:
                    resolve(organization_id)
                result.append(name)
            except (ProviderDisabled, ProviderConfigurationError, ProviderError):
                continue
        return result
