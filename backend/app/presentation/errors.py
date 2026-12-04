from __future__ import annotations

import logging

from flask import Flask, Response, jsonify

from app.shared.observability import request_log_context

logger = logging.getLogger("koinon.http")


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(400)
    def bad_request(_: object) -> tuple[Response, int]:
        return jsonify(error="invalid_request"), 400

    @app.errorhandler(404)
    def not_found(_: object) -> tuple[Response, int]:
        return jsonify(error="not_found"), 404

    @app.errorhandler(Exception)
    def unhandled_error(error: Exception) -> tuple[Response, int]:
        logger.exception("unhandled_request_error", extra=request_log_context())
        return jsonify(error="internal_error"), 500
