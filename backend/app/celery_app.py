from __future__ import annotations

import logging
from typing import Any
from uuid import uuid4

from celery import Celery
from kombu import Queue  # type: ignore[attr-defined]

from app.application.whatsapp import Dispatcher, WhatsAppProvider
from app.config import Settings
from app.infrastructure.whatsapp import (
    CloudWhatsAppProvider,
    CredentialCipher,
    MockWhatsAppProvider,
    PostgresWhatsAppStore,
    WhatsAppUnavailable,
)

settings = Settings.from_environment()
celery = Celery("koinon")
celery.conf.update(
    broker_url=settings.celery_broker_url,
    result_backend=settings.celery_result_backend,
    result_expires=86400,
    task_default_queue="connect",
    task_queues=(
        Queue("connect"),  # type: ignore[no-untyped-call]
        Queue("notifications"),  # type: ignore[no-untyped-call]
        Queue("diagnostics"),  # type: ignore[no-untyped-call]
        Queue("whatsapp"),  # type: ignore[no-untyped-call]
    ),
    task_track_started=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    task_time_limit=60,
    task_soft_time_limit=45,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
)
logger = logging.getLogger("koinon.tasks")

# The database outbox is the queue of record; the broker only carries the tick,
# so a lost or duplicated tick neither loses nor repeats a message.
if settings.whatsapp_messaging_enabled:
    celery.conf.beat_schedule = {
        "whatsapp-dispatch": {
            "task": "koinon.whatsapp.dispatch",
            "schedule": 10.0,
            "options": {"queue": "whatsapp", "expires": 9},
        }
    }


def build_dispatcher(configured: Settings) -> Dispatcher | None:
    if not (configured.whatsapp_messaging_enabled and configured.whatsapp_database_url
            and configured.whatsapp_credential_key):
        return None
    provider: WhatsAppProvider = (
        CloudWhatsAppProvider(configured.whatsapp_graph_api_version)
        if configured.whatsapp_provider == "cloud" else MockWhatsAppProvider())
    return Dispatcher(
        PostgresWhatsAppStore(configured.whatsapp_database_url), provider,
        CredentialCipher(configured.whatsapp_credential_key).decrypt,
        configured.whatsapp_outbound_enabled)


@celery.task(name="koinon.whatsapp.dispatch", queue="whatsapp", ignore_result=True)  # type: ignore[untyped-decorator]
def whatsapp_dispatch() -> dict[str, int]:
    dispatcher = build_dispatcher(settings)
    if dispatcher is None:
        return {}
    try:
        return dispatcher.run()
    except WhatsAppUnavailable:
        # The next tick tries again; unfinished claims become uncertain, not resent.
        logger.error("whatsapp_gateway_unavailable")
        return {}


class DiagnosticRetryError(ConnectionError):
    pass


@celery.task(
    bind=True,
    name="koinon.diagnostics.report",
    queue="diagnostics",
    autoretry_for=(ConnectionError,),
    retry_backoff=True,
    retry_backoff_max=300,
    retry_jitter=True,
    max_retries=3,
)  # type: ignore[untyped-decorator]
def diagnostic_report(self: Any, correlation_id: str | None = None) -> dict[str, str]:
    """A no-side-effect task used to verify routing, tracing, and worker execution."""
    task_id = self.request.id or str(uuid4())
    correlation = correlation_id or task_id
    logger.info(
        "diagnostic_task_processed",
        extra={"task_id": task_id, "correlation_id": correlation},
    )
    return {"task_id": task_id, "correlation_id": correlation, "status": "processed"}


@celery.task(bind=True, name="koinon.diagnostics.retry_probe", queue="diagnostics")  # type: ignore[untyped-decorator]
def retry_probe(self: Any, retries_before_success: int = 1) -> dict[str, str | int]:
    """Safe CI probe proving bounded retry behavior without sending external traffic."""
    if not 0 <= retries_before_success <= 3:
        raise ValueError("retries_before_success must be between 0 and 3")
    if self.request.retries < retries_before_success:
        raise self.retry(exc=DiagnosticRetryError("diagnostic retry"), countdown=1, max_retries=3)
    return {
        "task_id": self.request.id or str(uuid4()),
        "status": "retried",
        "retries": self.request.retries,
    }
