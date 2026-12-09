from __future__ import annotations

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from app.application.authorization import AuthenticationError
from app.infrastructure.auth import FirebaseIdTokenValidator


def test_firebase_validator_checks_signature_expiration_issuer_and_audience():
    project_id = "koinon-projeto"
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = (
        private_key.public_key()
        .public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode()
    )
    validator = FirebaseIdTokenValidator(project_id, fetcher=lambda: {"firebase-key": public_pem})
    now = datetime.now(UTC)
    base_claims = {
        "sub": "firebase-user-a",
        "iss": f"https://securetoken.google.com/{project_id}",
        "aud": project_id,
        "iat": now,
        "auth_time": int(now.timestamp()),
        "exp": now + timedelta(minutes=5),
        "role": "authenticated",
    }
    token = jwt.encode(base_claims, private_key, algorithm="RS256", headers={"kid": "firebase-key"})
    assert validator.validate(token).subject == "firebase-user-a"

    invalid_claims = (
        {**base_claims, "exp": now - timedelta(minutes=5)},
        {**base_claims, "iss": "https://securetoken.google.com/another-project"},
        {**base_claims, "aud": "another-project"},
        {**base_claims, "role": "service_role"},
        {key: value for key, value in base_claims.items() if key != "role"},
        {key: value for key, value in base_claims.items() if key != "auth_time"},
        {**base_claims, "sub": ""},
        {**base_claims, "sub": "x" * 129},
        {**base_claims, "auth_time": int(now.timestamp()) + 60},
    )
    for claims in invalid_claims:
        invalid = jwt.encode(
            claims, private_key, algorithm="RS256", headers={"kid": "firebase-key"}
        )
        try:
            validator.validate(invalid)
        except AuthenticationError:
            continue
        raise AssertionError("expected invalid Firebase ID token rejection")

    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    wrong_signature = jwt.encode(
        base_claims, other_key, algorithm="RS256", headers={"kid": "firebase-key"}
    )
    wrong_algorithm = jwt.encode(
        base_claims, private_key, algorithm="PS256", headers={"kid": "firebase-key"}
    )
    for invalid in (wrong_signature, wrong_algorithm):
        try:
            validator.validate(invalid)
        except AuthenticationError:
            continue
        raise AssertionError("expected forged Firebase token rejection")


# --- AUTH-01C.2: Google's endpoint publishes X.509 certificates, not bare public keys ---

PROJECT_ID = "koinon-projeto"


def _certificate_pem(private_key: rsa.RSAPrivateKey, *, common_name: str = "securetoken") -> str:
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, common_name)])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(private_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=6))
        .sign(private_key, hashes.SHA256())
    )
    return certificate.public_bytes(serialization.Encoding.PEM).decode()


def _claims(**overrides: object) -> dict[str, object]:
    now = datetime.now(UTC)
    claims: dict[str, object] = {
        "sub": "firebase-user-a",
        "iss": f"https://securetoken.google.com/{PROJECT_ID}",
        "aud": PROJECT_ID,
        "iat": now,
        "auth_time": int(now.timestamp()),
        "exp": now + timedelta(minutes=5),
        "role": "authenticated",
    }
    claims.update(overrides)
    return claims


def _sign(key: rsa.RSAPrivateKey, kid: str = "cert-key", **overrides: object) -> str:
    return jwt.encode(_claims(**overrides), key, algorithm="RS256", headers={"kid": kid})


def test_x509_certificate_from_google_endpoint_verifies_a_valid_token():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    validator = FirebaseIdTokenValidator(
        PROJECT_ID, fetcher=lambda: {"cert-key": _certificate_pem(key)}
    )
    assert validator.validate(_sign(key)).subject == "firebase-user-a"
    assert validator.validate_for_provisioning(_sign(key, role=None)).subject == "firebase-user-a"


def test_x509_certificate_keeps_every_claim_check():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    validator = FirebaseIdTokenValidator(
        PROJECT_ID, fetcher=lambda: {"cert-key": _certificate_pem(key)}
    )
    now = datetime.now(UTC)
    assert validator.validate(_sign(key)).subject == "firebase-user-a"  # positive control
    rejected = (
        _sign(key, exp=now - timedelta(minutes=5)),
        _sign(key, iss="https://securetoken.google.com/another-project"),
        _sign(key, aud="another-project"),
        _sign(key, role="service_role"),
        _sign(key, sub=""),
        _sign(key, auth_time=int(now.timestamp()) + 60),
    )
    for token in rejected:
        with pytest.raises(AuthenticationError):
            validator.validate(token)


def test_x509_certificate_rejects_wrong_signature_and_unknown_kid():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    validator = FirebaseIdTokenValidator(
        PROJECT_ID, fetcher=lambda: {"cert-key": _certificate_pem(key)}
    )
    with pytest.raises(AuthenticationError):
        validator.validate(_sign(other))
    with pytest.raises(AuthenticationError):
        validator.validate(_sign(key, kid="not-published"))


@pytest.mark.parametrize(
    "bad",
    [
        "not a certificate",
        "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n",
        "",
    ],
)
def test_invalid_certificate_material_is_rejected_without_leaking_it(bad: str):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    validator = FirebaseIdTokenValidator(PROJECT_ID, fetcher=lambda: {"cert-key": bad})
    token = _sign(key)
    with pytest.raises(AuthenticationError) as caught:
        validator.validate(token)
    assert token not in str(caught.value)
    assert "BEGIN" not in str(caught.value)


def test_certificate_rotation_loads_the_new_key_when_the_kid_is_unknown():
    old_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    new_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    published = [{"old": _certificate_pem(old_key)}]
    calls: list[int] = []

    def fetcher() -> dict[str, str]:
        calls.append(1)
        return published[-1]

    validator = FirebaseIdTokenValidator(PROJECT_ID, fetcher=fetcher)
    assert validator.validate(_sign(old_key, kid="old")).subject == "firebase-user-a"
    published.append({"new": _certificate_pem(new_key)})
    assert validator.validate(_sign(new_key, kid="new")).subject == "firebase-user-a"
    assert len(calls) == 2
    # The retired key no longer verifies once Google stops publishing it.
    with pytest.raises(AuthenticationError):
        validator.validate(_sign(old_key, kid="old"))
