"""Operator-only lifecycle commands. There is no HTTP route for these actions."""

from __future__ import annotations

import uuid
from collections.abc import Callable

import click
from flask import current_app
from flask.cli import AppGroup

from app.application.identity import (
    IdentityDependencyUnavailable,
    IdentityFlowError,
    IdentityService,
)

identity_cli = AppGroup("identity", help="Revoke or deactivate canonical identities.")


def _service() -> IdentityService:
    service = current_app.extensions.get("koinon_identity_service")
    if not isinstance(service, IdentityService):
        raise click.ClickException("identity broker is not configured")
    return service


def _run(action: str, call: Callable[[], str]) -> None:
    try:
        status = call()
    except IdentityFlowError as error:
        raise click.ClickException(error.code) from error
    except IdentityDependencyUnavailable as error:
        # The registry change may already be committed; the command is idempotent.
        raise click.ClickException("dependency_unavailable: retry the command") from error
    click.echo(f"{action}: {status}")


@identity_cli.command("revoke-firebase")
@click.option("--issuer", required=True)
@click.option("--subject", required=True)
@click.option("--reason", required=True, help="snake_case reason, e.g. account_compromised")
def revoke_firebase(issuer: str, subject: str, reason: str) -> None:
    service = _service()
    _run("revoke-firebase",
         lambda: service.revoke_firebase(issuer, subject, reason, uuid.uuid4()))


@identity_cli.command("deactivate")
@click.option("--identity-id", required=True, type=click.UUID)
@click.option("--reason", required=True, help="snake_case reason, e.g. offboarded")
def deactivate(identity_id: uuid.UUID, reason: str) -> None:
    service = _service()
    _run("deactivate",
         lambda: service.deactivate_identity(identity_id, reason, uuid.uuid4()))


@identity_cli.command("revoke-sessions")
@click.option("--issuer", required=True)
@click.option("--subject", required=True)
@click.option("--reason", required=True, help="snake_case reason, e.g. device_lost")
def revoke_sessions(issuer: str, subject: str, reason: str) -> None:
    """Sign the account out everywhere without disabling it."""
    service = _service()
    _run("revoke-sessions",
         lambda: service.revoke_account_sessions(issuer, subject, reason, uuid.uuid4()))
