from __future__ import annotations

from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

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
