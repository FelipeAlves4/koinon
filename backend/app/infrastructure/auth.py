from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, cast
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import jwt

from app.application.authorization import AuthenticationError
from app.domain.auth import AuthenticatedPrincipal, AuthProvider, TokenValidator

JwksFetcher = Callable[[], dict[str, object]]


@dataclass(slots=True)
class SupabaseJwtValidator(TokenValidator):
    issuer: str
    audience: str
    jwks_url: str
    timeout_seconds: float = 3.0
    fetcher: JwksFetcher | None = None
    _keys: dict[str, object] = field(default_factory=dict, init=False)
    _keys_loaded_at: float = field(default=0.0, init=False)

    def validate(self, token: str) -> AuthenticatedPrincipal:
        if not token:
            raise AuthenticationError("missing bearer token")
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            algorithm = header.get("alg")
            if not isinstance(kid, str) or algorithm not in {"RS256", "ES256"}:
                raise AuthenticationError("unsupported token header")
            key = self._key(kid)
            claims = jwt.decode(
                token,
                cast(Any, key),
                algorithms=[algorithm],
                audience=self.audience,
                issuer=self.issuer,
                options={"require": ["exp", "sub", "iss", "aud"]},
                leeway=5,
            )
        except (jwt.PyJWTError, ValueError, TypeError) as error:
            raise AuthenticationError("invalid access token") from error
        subject = claims.get("sub")
        if not isinstance(subject, str) or not subject:
            raise AuthenticationError("invalid access token subject")
        return AuthenticatedPrincipal(subject=subject, claims=claims)

    def _key(self, kid: str) -> object:
        if time.monotonic() - self._keys_loaded_at > 300 or kid not in self._keys:
            self._load_keys()
        key = self._keys.get(kid)
        if key is None:
            raise AuthenticationError("unknown token key")
        return key

    def _load_keys(self) -> None:
        payload = self.fetcher() if self.fetcher else self._download_keys()
        raw_keys = payload.get("keys")
        if not isinstance(raw_keys, list):
            raise AuthenticationError("invalid identity key set")
        keys: dict[str, object] = {}
        for raw_key in raw_keys:
            if not isinstance(raw_key, dict) or not isinstance(raw_key.get("kid"), str):
                continue
            try:
                keys[raw_key["kid"]] = jwt.PyJWK.from_dict(raw_key).key
            except jwt.PyJWTError:
                continue
        if not keys:
            raise AuthenticationError("identity key set has no usable keys")
        self._keys = keys
        self._keys_loaded_at = time.monotonic()

    def _download_keys(self) -> dict[str, object]:
        try:
            with urlopen(self.jwks_url, timeout=self.timeout_seconds) as response:  # noqa: S310
                payload = json.loads(response.read())
        except (HTTPError, URLError, TimeoutError, ValueError) as error:
            raise AuthenticationError("identity provider is unavailable") from error
        if not isinstance(payload, dict):
            raise AuthenticationError("invalid identity key set")
        return payload


@dataclass(slots=True)
class SupabaseAuthProvider(AuthProvider):
    validator: TokenValidator

    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        return self.validator.validate(token)


class DisabledFirebaseAuthProvider(AuthProvider):
    """Placeholder only; Firebase cannot be enabled without identity-equivalence work."""

    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        raise AuthenticationError("firebase authentication is disabled")


class UnconfiguredAuthProvider(AuthProvider):
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        raise AuthenticationError("supabase authentication is not configured")
