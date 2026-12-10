"""Gera os segredos DESCARTÁVEIS da homologação (koinon-hml) e os imprime como linhas KEY='valor'.

Roda dentro da imagem do backend (já traz PyJWT[crypto] e cryptography), sem rede:
    docker run --rm --network none -i koinon-hml/backend:<tag> python - < gen-secrets.py
Nada é lido de produção. O resultado é gravado por init.sh em /opt/koinon-hml/config/hml.env (modo 600).
"""
import base64
import json
import secrets
import time
import uuid

import jwt
from cryptography.hazmat.primitives.asymmetric import ec


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def typable_password(length: int = 16) -> str:
    # Sem caracteres ambíguos (0/O, 1/l/I): a senha é digitada no celular.
    alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


# Chave de assinatura ES256 (o Flask só aceita RS256/ES256 via JWKS): mesmo formato de supabase/tests/generate_signing_key.mjs.
private = ec.generate_private_key(ec.SECP256R1())
numbers = private.private_numbers()
x = b64url(numbers.public_numbers.x.to_bytes(32, "big"))
y = b64url(numbers.public_numbers.y.to_bytes(32, "big"))
d = b64url(numbers.private_value.to_bytes(32, "big"))
kid = str(uuid.uuid4())
private_jwk = {"kty": "EC", "crv": "P-256", "x": x, "y": y, "d": d, "kid": kid, "use": "sig",
               "key_ops": ["sign", "verify"], "alg": "ES256", "ext": True}
public_jwk = {"kty": "EC", "crv": "P-256", "x": x, "y": y, "kid": kid, "use": "sig",
              "key_ops": ["verify"], "alg": "ES256", "ext": True}

jwt_secret = secrets.token_hex(32)
legacy_oct = {"kty": "oct", "k": b64url(jwt_secret.encode()), "alg": "HS256"}
ten_years = int(time.time()) + 10 * 365 * 24 * 3600


def legacy_key(role: str) -> str:
    return jwt.encode({"iss": "koinon-hml", "role": role, "exp": ten_years}, jwt_secret, algorithm="HS256")


values = {
    "HML_ENV_ID": "koinon-hml",
    "HML_DB_PASSWORD": secrets.token_hex(24),
    "HML_CENTER_DB_PASSWORD": secrets.token_hex(24),
    "HML_JWT_SECRET": jwt_secret,
    # GoTrue: chave ES256 (assina) + a chave simétrica SÓ para verificar as chaves legadas anon/service_role (HS256), como no formato do Supabase.
    # Sem a segunda entrada o Auth recusa o service_role com "signing method HS256 is invalid" (provado no CI de homologação).
    "HML_JWT_KEYS": json.dumps([private_jwk, {**legacy_oct, "kid": str(uuid.uuid4()), "key_ops": ["verify"]}], separators=(",", ":")),
    "HML_JWKS": json.dumps({"keys": [legacy_oct, public_jwk]}, separators=(",", ":")),
    "HML_ANON_KEY": legacy_key("anon"),
    "HML_SERVICE_KEY": legacy_key("service_role"),
    "HML_MEMORY_SECRET": secrets.token_hex(32),
    "HML_TELEMETRY_SECRET": secrets.token_hex(32),
    "HML_IDEMPOTENCY_SECRET": secrets.token_hex(32),
    "HML_E2E_PASSWORD": typable_password(),
}
for key, value in values.items():
    assert "'" not in value and "$" not in value and "\n" not in value, key   # seguro dentro de aspas simples do env-file
    print(f"{key}='{value}'")
