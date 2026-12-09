"""Webhook behind the Next.js route, and the operator-assisted setup commands."""
from __future__ import annotations

import logging
import os
from uuid import UUID

import click
import psycopg
from flask import Blueprint, current_app, jsonify, request
from flask.cli import AppGroup
from flask.typing import ResponseReturnValue

from app.application.whatsapp import ingest_webhook, valid_signature
from app.infrastructure.whatsapp import CredentialCipher, WhatsAppUnavailable

whatsapp_blueprint = Blueprint("whatsapp", __name__)
whatsapp_cli = AppGroup("whatsapp", help="Operator-assisted WhatsApp Cloud API setup.")

# Meta documents webhook payloads of up to 3 MB.
MAX_BODY_BYTES = 3 * 1024 * 1024


@whatsapp_blueprint.post("/whatsapp/webhook")
def webhook() -> ResponseReturnValue:
    store = current_app.extensions.get("koinon_whatsapp_store")
    secret = current_app.extensions.get("koinon_whatsapp_app_secret")
    if not store or not secret:
        return jsonify({"error": "unavailable"}), 503
    if request.content_length is None or request.content_length > MAX_BODY_BYTES:
        return jsonify({"error": "payload too large"}), 413
    raw = request.get_data()
    # Checked again here, over the original bytes forwarded by the web server.
    if not valid_signature(raw, request.headers.get("X-Hub-Signature-256", ""), secret):
        return jsonify({"error": "invalid signature"}), 401
    try:
        handled, total = ingest_webhook(raw, store)
    except (ValueError, RecursionError):
        return jsonify({"error": "invalid payload"}), 400
    except WhatsAppUnavailable:
        logging.getLogger("koinon.audit").error("whatsapp_gateway_unavailable")
        return jsonify({"error": "unavailable"}), 503
    return jsonify({"handled": handled, "total": total})


def _operator(query: str, arguments: list[object]) -> None:
    dsn = os.getenv("KOINON_WHATSAPP_OPERATOR_DATABASE_URL", "").strip()
    if not dsn:
        raise click.ClickException("KOINON_WHATSAPP_OPERATOR_DATABASE_URL is required")
    try:
        with psycopg.connect(dsn, connect_timeout=5) as connection:
            connection.execute(query, arguments)
    except psycopg.Error as error:
        # The SQLSTATE is enough to diagnose; the detail may quote the arguments.
        raise click.ClickException(f"database refused the operation ({error.sqlstate})") from None


@whatsapp_cli.command("connect")
@click.option("--organization", type=click.UUID, required=True)
@click.option("--waba", required=True, help="WhatsApp Business Account ID.")
@click.option("--phone-number-id", required=True)
@click.option("--per-minute", type=click.IntRange(1, 600), default=20)
@click.option("--daily", type=click.IntRange(1, 100000), default=250)
def connect(organization: UUID, waba: str, phone_number_id: str, per_minute: int,
            daily: int) -> None:
    """Register a number. The access token is typed, never passed as an argument."""
    key = os.getenv("KOINON_WHATSAPP_CREDENTIAL_KEY", "").strip()
    try:
        cipher = CredentialCipher(key)
    except ValueError as error:
        raise click.ClickException("KOINON_WHATSAPP_CREDENTIAL_KEY is invalid") from error
    token = click.prompt("Access token", hide_input=True).strip()
    if len(token) < 20:
        raise click.ClickException("access token is too short")
    _operator("select koinon_whatsapp.operator_connect(%s, %s, %s, %s, %s, %s)",
              [organization, waba, phone_number_id,
               cipher.encrypt(token, str(organization), phone_number_id), per_minute, daily])
    click.echo("Connection saved. The worker will validate it.")


@whatsapp_cli.command("template")
@click.option("--organization", type=click.UUID, required=True)
@click.option("--name", required=True)
@click.option("--language", default="pt_BR")
@click.option("--category", type=click.Choice(["utility", "marketing"]), required=True)
@click.option("--purpose", type=click.Choice(["acolhimento", "eventos", "comunicados"]),
              required=True)
@click.option("--body", required=True, help="Approved body, with {{1}}, {{2}}...")
@click.option("--variables", default="", help="Comma separated source of each position.")
@click.option("--status", type=click.Choice(["approved", "paused", "rejected", "disabled"]),
              default="approved")
def template(organization: UUID, name: str, language: str, category: str, purpose: str,
             body: str, variables: str, status: str) -> None:
    """Mirror a template exactly as Meta approved it."""
    sources = [item.strip() for item in variables.split(",") if item.strip()]
    _operator("select koinon_whatsapp.operator_save_template(%s, %s, %s, %s, %s, %s, %s, %s)",
              [organization, name, language, category, purpose, body, sources, status])
    click.echo("Template saved.")


@whatsapp_cli.command("pause-all")
def pause_all() -> None:
    """Global kill switch: no organization sends."""
    _operator("select koinon_whatsapp.operator_pause_all(true)", [])
    click.echo("All sending paused.")


@whatsapp_cli.command("resume-all")
def resume_all() -> None:
    _operator("select koinon_whatsapp.operator_pause_all(false)", [])
    click.echo("Global pause removed.")
