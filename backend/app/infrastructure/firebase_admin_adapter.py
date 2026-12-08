"""Firebase Admin SDK adapter. Server-only; credentials come from a mounted file.

Only Auth user management is used (no Cloud Functions, no paid plan). Errors are
mapped to ``IdentityDependencyUnavailable`` so every flow fails closed and no
provider detail reaches logs or responses.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

import firebase_admin  # type: ignore[import-untyped]
from firebase_admin import auth, credentials

from app.application.identity import IdentityDependencyUnavailable
from app.domain.identity import FirebaseAccountState

logger = logging.getLogger("koinon.audit")
_APP_NAME = "koinon-identity"
_DATABASE_ROLE = "authenticated"


class FirebaseAdminAccountAdmin:
    def __init__(self, app: Any, auth_module: Any = auth) -> None:
        self._app = app
        self._auth = auth_module

    @classmethod
    def from_credentials_file(cls, path: str, project_id: str) -> FirebaseAdminAccountAdmin:
        """Raises ``ValueError``/``OSError`` when the credential is missing or foreign."""
        credential = credentials.Certificate(path)
        if credential.project_id != project_id:
            raise ValueError("Firebase credential belongs to another project")
        try:
            app = firebase_admin.get_app(_APP_NAME)
        except ValueError:
            app = firebase_admin.initialize_app(
                credential, {"projectId": project_id, "httpTimeout": 5}, name=_APP_NAME
            )
        if app.project_id != project_id:
            raise ValueError("Firebase app already initialised for another project")
        return cls(app)

    def _user(self, subject: str) -> Any | None:
        try:
            return self._auth.get_user(subject, app=self._app)
        except self._auth.UserNotFoundError:
            return None
        except Exception as error:  # SDK, transport and credential errors
            raise IdentityDependencyUnavailable("Firebase Admin is unavailable") from error

    def _call(self, operation: str, *args: object) -> None:
        try:
            getattr(self._auth, operation)(*args, app=self._app)
        except Exception as error:
            raise IdentityDependencyUnavailable("Firebase Admin is unavailable") from error

    def account_state(self, subject: str) -> FirebaseAccountState | None:
        user = self._user(subject)
        if user is None:
            return None
        valid_after = user.tokens_valid_after_timestamp
        return FirebaseAccountState(
            disabled=bool(user.disabled),
            tokens_valid_after=(
                datetime.fromtimestamp(valid_after / 1000, UTC) if valid_after else None
            ),
        )

    def grant_database_role(self, subject: str) -> None:
        user = self._user(subject)
        if user is None:
            raise IdentityDependencyUnavailable("Firebase account no longer exists")
        claims = dict(user.custom_claims or {})
        current = claims.get("role")
        if current == _DATABASE_ROLE:
            return
        if current is not None:
            # Someone else owns this claim: never overwrite it silently.
            logger.error("firebase_role_claim_conflict")
            raise IdentityDependencyUnavailable("unexpected role claim on Firebase account")
        claims["role"] = _DATABASE_ROLE
        self._call("set_custom_user_claims", subject, claims)

    def revoke_database_role(self, subject: str) -> None:
        user = self._user(subject)
        if user is None:
            return
        claims = dict(user.custom_claims or {})
        if claims.get("role") == _DATABASE_ROLE:
            del claims["role"]
            self._call("set_custom_user_claims", subject, claims or None)
        self._call("revoke_refresh_tokens", subject)

    def revoke_sessions(self, subject: str) -> None:
        if self._user(subject) is None:
            return
        self._call("revoke_refresh_tokens", subject)
