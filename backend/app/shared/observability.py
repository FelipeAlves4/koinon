from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, datetime

from flask import Flask, Response, g, request


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in ("request_id", "correlation_id", "task_id"):
            value = getattr(record, key, None)
            if value:
                payload[key] = value
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("koinon")
    logger.handlers = [handler]
    logger.setLevel(level)
    logger.propagate = False


def register_request_context(app: Flask) -> None:
    @app.before_request
    def establish_request_context() -> None:
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        correlation_id = request.headers.get("X-Correlation-ID") or request_id
        g.request_id = request_id[:128]
        g.correlation_id = correlation_id[:128]

    @app.after_request
    def attach_request_context(response: Response) -> Response:
        response.headers["X-Request-ID"] = g.get("request_id", "")
        response.headers["X-Correlation-ID"] = g.get("correlation_id", "")
        response.headers["Cache-Control"] = "no-store"
        return response


def request_log_context() -> dict[str, str]:
    return {
        "request_id": g.get("request_id", ""),
        "correlation_id": g.get("correlation_id", ""),
    }
