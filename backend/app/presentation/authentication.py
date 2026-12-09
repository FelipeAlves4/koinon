from __future__ import annotations

from collections.abc import Callable
from functools import wraps
from typing import cast

from flask import current_app, g, jsonify, request

from app.application.authorization import (
    AuthenticationError,
    AuthorizationError,
    AuthorizationService,
)
from app.application.identity import IdentityDependencyUnavailable, IdentityFlowError
from app.domain.auth import AuthProvider, TenantContext
from app.infrastructure.supabase import SupabaseDenied, SupabaseUnavailable

View = Callable[..., object]


def bearer_token() -> str:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AuthenticationError("missing bearer token")
    return token.strip()


def require_tenant(*, roles: frozenset[str]) -> Callable[[View], View]:
    def decorator(handler: View) -> View:
        @wraps(handler)
        def wrapped(*args: object, **kwargs: object) -> object:
            try:
                token = bearer_token()
                provider = cast(AuthProvider, current_app.extensions["koinon_auth_provider"])
                authorization = current_app.extensions["koinon_authorization"]
                assert isinstance(authorization, AuthorizationService)
                principal = provider.authenticate(token)
                organization_id = str(kwargs.get("organization_id", ""))
                g.tenant_context = authorization.resolve(token, principal, organization_id, roles)
                g.access_token = token
            except AuthenticationError:
                return jsonify(error="unauthenticated"), 401
            except IdentityFlowError as error:
                status = 403 if error.http_status == 403 else 401
                return jsonify(error="forbidden" if status == 403 else "unauthenticated"), status
            except AuthorizationError:
                return jsonify(error="forbidden"), 403
            except SupabaseDenied:
                return jsonify(error="forbidden"), 403
            except (SupabaseUnavailable, IdentityDependencyUnavailable):
                return jsonify(error="dependency_unavailable"), 503
            return handler(*args, **kwargs)

        return wrapped

    return decorator


def tenant_context() -> TenantContext:
    context = g.get("tenant_context")
    if not isinstance(context, TenantContext):
        raise AuthorizationError("tenant context is required")
    return context
