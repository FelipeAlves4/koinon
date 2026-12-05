from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Protocol

Role = str


@dataclass(frozen=True, slots=True)
class AuthenticatedPrincipal:
    subject: str
    claims: Mapping[str, object] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class TenantContext:
    organization_id: str
    principal: AuthenticatedPrincipal
    role: Role


@dataclass(frozen=True, slots=True)
class Membership:
    organization_id: str
    user_id: str
    role: Role
    active: bool


@dataclass(frozen=True, slots=True)
class Organization:
    organization_id: str
    status: str


class TokenValidator(Protocol):
    def validate(self, token: str) -> AuthenticatedPrincipal: ...


class AuthProvider(Protocol):
    def authenticate(self, token: str) -> AuthenticatedPrincipal: ...


class TenantRepository(Protocol):
    def active_membership(
        self, token: str, user_id: str, organization_id: str
    ) -> Membership | None: ...

    def organization(self, token: str, organization_id: str) -> Organization | None: ...
