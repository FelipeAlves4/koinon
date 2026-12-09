"""Complete mock flow against a disposable database, as the least-privilege login."""
from __future__ import annotations

import base64
import json
import os
from collections.abc import Iterator
from uuid import uuid4

import psycopg
import pytest

from app.application.whatsapp import Dispatcher, ingest_webhook
from app.infrastructure.whatsapp import (
    CredentialCipher,
    MockWhatsAppProvider,
    PostgresWhatsAppStore,
    WhatsAppUnavailable,
)

GATEWAY_DSN = os.getenv("KOINON_WHATSAPP_TEST_DSN", "")
ADMIN_DSN = os.getenv("KOINON_WHATSAPP_ADMIN_TEST_DSN", "")
pytestmark = pytest.mark.skipif(
    not (GATEWAY_DSN and ADMIN_DSN), reason="needs a disposable local database")

KEY = base64.b64encode(bytes(range(32))).decode()
ORG, PERSON, NUMBER = str(uuid4()), str(uuid4()), "500000000000001"


@pytest.fixture
def admin() -> Iterator[psycopg.Connection]:
    assert "127.0.0.1" in ADMIN_DSN or "localhost" in ADMIN_DSN
    with psycopg.connect(ADMIN_DSN, autocommit=True) as connection:
        yield connection


def seed(admin: psycopg.Connection) -> None:
    congregation, campaign, template = uuid4(), uuid4(), uuid4()
    token = CredentialCipher(KEY).encrypt("synthetic-token-value-only", ORG, NUMBER)
    admin.execute("insert into public.organizations(id, name) values (%s, 'Fluxo mock')", [ORG])
    admin.execute("insert into public.congregations(id, organization_id, name)"
                  " values (%s, %s, 'Sintética')", [congregation, ORG])
    admin.execute("insert into public.people(id, organization_id, congregation_id, name, status,"
                  " phone) values (%s, %s, %s, 'Fluxo Sintético', 'membro', '+5511960000001')",
                  [PERSON, ORG, congregation])
    admin.execute("insert into public.communication_preferences(organization_id, person_id,"
                  " channel, purpose, allowed, recorded_at)"
                  " values (%s, %s, 'whatsapp', 'comunicados', true, now())", [ORG, PERSON])
    admin.execute("select koinon_whatsapp.operator_connect(%s, '600000000000001', %s, %s)",
                  [ORG, NUMBER, token])
    admin.execute("insert into public.whatsapp_templates(id, organization_id, name, language,"
                  " category, purpose, body)"
                  " values (%s, %s, 'fluxo', 'pt_BR', 'utility', 'comunicados', 'Olá')",
                  [template, ORG])
    admin.execute(
        "insert into public.whatsapp_campaigns(id, organization_id, name, kind, template_id,"
        " purpose, phone_number_id, body, request_key, eligible, created_by)"
        " values (%s, %s, 'Fluxo', 'template', %s, 'comunicados', %s, 'Olá', gen_random_uuid(),"
        " 1, 'f0000000-0000-4000-8000-0000000000f2')", [campaign, ORG, template, NUMBER])
    admin.execute(
        "insert into public.communication_outbox(organization_id, campaign_id, person_id,"
        " purpose, provider, rendered_body, template_parameters, recipient_phone, scheduled_at,"
        " status, idempotency_key) values (%s, %s, %s, 'comunicados', 'whatsapp_cloud', 'Olá',"
        " '[]', '+5511960000001', now(), 'pendente', encode(extensions.digest(%s, 'sha256'),"
        " 'hex'))", [ORG, campaign, PERSON, str(campaign)])


def test_mock_flow_from_queue_to_webhook(admin: psycopg.Connection) -> None:
    seed(admin)
    store = PostgresWhatsAppStore(GATEWAY_DSN)
    dispatcher = Dispatcher(store, MockWhatsAppProvider(), CredentialCipher(KEY).decrypt, False)
    # The first run validates the number and then sends the queued message.
    counts = dispatcher.run()
    assert counts["accepted"] == 1
    assert dispatcher.run()["accepted"] == 0
    row = admin.execute("select status, provider_message_id, mocked from"
                        " public.communication_outbox where organization_id = %s", [ORG]).fetchone()
    assert row is not None and row[0] == "aceita" and row[2] is True

    payload = json.dumps({"object": "whatsapp_business_account", "entry": [{"changes": [{
        "field": "messages", "value": {
            "metadata": {"phone_number_id": NUMBER},
            "statuses": [{"id": row[1], "status": "delivered", "timestamp": "1760000000"}],
        }}]}]}).encode()
    assert ingest_webhook(payload, store) == (1, 1)
    assert ingest_webhook(payload, store) == (1, 1)
    status = admin.execute("select status from public.communication_outbox"
                           " where organization_id = %s", [ORG]).fetchone()
    assert status == ("entregue",)


def test_privileged_login_is_refused() -> None:
    with pytest.raises(WhatsAppUnavailable):
        PostgresWhatsAppStore(ADMIN_DSN).claim_send(True)
