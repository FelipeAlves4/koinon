from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, cast
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import jwt
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from cryptography.hazmat.primitives.serialization import load_pem_public_key

from app.application.authorization import AuthenticationError
from app.domain.auth import AuthenticatedPrincipal, AuthProvider, TokenValidator

JwksFetcher = Callable[[], dict[str, object]]
FirebaseCertificateFetcher = Callable[[], dict[str, str]]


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


_MIN_RSA_BITS = 2048


def _rsa_public_key(material: str) -> RSAPublicKey | None:
    """RSA key from an X.509 certificate PEM (Google) or a public-key PEM; None if unusable."""
    data = material.encode()
    try:
        if b"BEGIN CERTIFICATE" in data:
            key: object = x509.load_pem_x509_certificate(data).public_key()
        else:
            key = load_pem_public_key(data)
    except (ValueError, TypeError):
        return None
    if isinstance(key, RSAPublicKey) and key.key_size >= _MIN_RSA_BITS:
        return key
    return None


@dataclass(slots=True)
class FirebaseIdTokenValidator(TokenValidator):
    """Verifies Firebase ID tokens against Google's rotating Secure Token certificates."""

    project_id: str
    timeout_seconds: float = 3.0
    fetcher: FirebaseCertificateFetcher | None = None
    _certificates: dict[str, RSAPublicKey] = field(default_factory=dict, init=False)
    _certificates_loaded_at: float = field(default=0.0, init=False)

    @property
    def issuer(self) -> str:
        return f"https://securetoken.google.com/{self.project_id}"

    def validate(self, token: str) -> AuthenticatedPrincipal:
        return self._verify(token, require_database_role=True)

    def validate_for_provisioning(self, token: str) -> AuthenticatedPrincipal:
        """Same cryptographic checks; the backend-issued role claim may be absent.

        A first sign-in has no custom claim yet. A present role claim must still be
        exactly ``authenticated``; any other value is rejected.
        """
        return self._verify(token, require_database_role=False)

    def _verify(self, token: str, *, require_database_role: bool) -> AuthenticatedPrincipal:
        if not token:
            raise AuthenticationError("missing Firebase ID token")
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if not isinstance(kid, str) or header.get("alg") != "RS256":
                raise AuthenticationError("unsupported Firebase token header")
            claims = jwt.decode(
                token,
                self._certificate(kid),
                algorithms=["RS256"],
                audience=self.project_id,
                issuer=self.issuer,
                options={"require": ["exp", "iat", "auth_time", "sub", "iss", "aud"]},
                leeway=5,
            )
        except (jwt.PyJWTError, ValueError, TypeError) as error:
            raise AuthenticationError("invalid Firebase ID token") from error
        subject = claims.get("sub")
        if not isinstance(subject, str) or not 1 <= len(subject) <= 128:
            raise AuthenticationError("invalid Firebase subject")
        role = claims.get("role")
        if role != "authenticated" and (require_database_role or role is not None):
            raise AuthenticationError("Firebase token has no authenticated database role")
        firebase_claims = claims.get("firebase")
        if isinstance(firebase_claims, dict) and (
            firebase_claims.get("sign_in_provider") == "anonymous"
        ):
            raise AuthenticationError("anonymous Firebase accounts are not accepted")
        auth_time = claims.get("auth_time")
        issued_at = claims.get("iat")
        if (not isinstance(auth_time, int) or isinstance(auth_time, bool)
                or not isinstance(issued_at, int)
                or auth_time < 0 or auth_time > issued_at):
            raise AuthenticationError("invalid Firebase authentication time")
        return AuthenticatedPrincipal(subject=subject, claims=claims)

    def _certificate(self, kid: str) -> RSAPublicKey:
        if time.monotonic() - self._certificates_loaded_at > 3600 or kid not in self._certificates:
            self._load_certificates()
        certificate = self._certificates.get(kid)
        if certificate is None:
            raise AuthenticationError("unknown Firebase certificate")
        return certificate

    def _load_certificates(self) -> None:
        certificates = self.fetcher() if self.fetcher else self._download_certificates()
        if not certificates or not all(
            isinstance(kid, str) and isinstance(value, str) for kid, value in certificates.items()
        ):
            raise AuthenticationError("invalid Firebase certificate set")
        # Google publishes X.509 certificates; PyJWT needs the RSA public key inside.
        # Entries that cannot be parsed are dropped, and a set with no usable key is refused.
        keys = {kid: key for kid, value in certificates.items() if (key := _rsa_public_key(value))}
        if not keys:
            raise AuthenticationError("invalid Firebase certificate set")
        self._certificates = keys
        self._certificates_loaded_at = time.monotonic()

    def _download_certificates(self) -> dict[str, str]:
        endpoint = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
        try:
            with urlopen(endpoint, timeout=self.timeout_seconds) as response:  # noqa: S310
                payload = json.loads(response.read())
        except (HTTPError, URLError, TimeoutError, ValueError) as error:
            raise AuthenticationError("Firebase certificate service is unavailable") from error
        if not isinstance(payload, dict) or not all(
            isinstance(kid, str) and isinstance(value, str) for kid, value in payload.items()
        ):
            raise AuthenticationError("invalid Firebase certificate set")
        return payload


@dataclass(slots=True)
class FirebaseAuthProvider(AuthProvider):
    validator: TokenValidator

    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        return self.validator.validate(token)


@dataclass(slots=True)
class FirebaseTenantAuthProvider(AuthProvider):
    """Firebase caller for operational routes, mapped to the canonical identity.

    ``check_session`` enforces account state and revocation; ``resolve_identity``
    asks the database, with the caller's own token, which identity it is.
    """

    validator: TokenValidator
    check_session: Callable[[str], str]
    resolve_identity: Callable[[str], object]

    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        principal = self.validator.validate(token)
        if self.check_session(token) != "active":
            raise AuthenticationError("Firebase session is not active")
        identity_id = self.resolve_identity(token)
        if not isinstance(identity_id, str) or not identity_id:
            raise AuthenticationError("identity is not linked or not active")
        return AuthenticatedPrincipal(subject=identity_id, claims=principal.claims)


@dataclass(slots=True)
class IssuerRoutingAuthProvider(AuthProvider):
    """Picks a verifier by the *unverified* issuer; each verifier checks it all."""

    default: AuthProvider
    firebase_issuer: str
    firebase: AuthProvider

    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        try:
            claims = jwt.decode(token, options={"verify_signature": False})
        except jwt.PyJWTError as error:
            raise AuthenticationError("invalid access token") from error
        if claims.get("iss") == self.firebase_issuer:
            return self.firebase.authenticate(token)
        return self.default.authenticate(token)


class UnconfiguredAuthProvider(AuthProvider):
    def authenticate(self, token: str) -> AuthenticatedPrincipal:
        raise AuthenticationError("supabase authentication is not configured")
