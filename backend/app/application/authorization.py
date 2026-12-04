from __future__ import annotations

from app.domain.auth import AuthenticatedPrincipal, TenantContext, TenantRepository


class AuthenticationError(RuntimeError):
    pass


class AuthorizationError(RuntimeError):
    pass


class AuthorizationService:
    def __init__(self, repository: TenantRepository) -> None:
        self._repository = repository

    def resolve(
        self,
        token: str,
        principal: AuthenticatedPrincipal,
        organization_id: str,
        allowed_roles: frozenset[str],
    ) -> TenantContext:
        membership = self._repository.active_membership(token, principal.subject, organization_id)
        if membership is None or not membership.active or membership.role not in allowed_roles:
            raise AuthorizationError("organization access is not authorized")
        organization = self._repository.organization(token, organization_id)
        if organization is None or organization.status != "active":
            raise AuthorizationError("organization is not active")
        return TenantContext(
            organization_id=organization_id,
            principal=principal,
            role=membership.role,
        )
