from __future__ import annotations

from typing import Any
from uuid import uuid4

import pytest
from flask import Flask
from flask.testing import FlaskClient

from app.infrastructure.signup import SignupUnavailable
from app.presentation.signup import signup_blueprint

SLUG = "A" * 22
HEADERS = {"X-Koinon-Forms-Token": "synthetic-ingress-token"}


class FakeGateway:
    def __init__(self) -> None:
        self.calls: list[tuple[Any, ...]] = []
        self.outcome = "accepted"
        self.down = False

    def public_link(self, slug: str) -> dict[str, Any] | None:
        return {"title": "Sintético"}

    def submit(self, *arguments: Any) -> str:
        if self.down:
            raise SignupUnavailable("down")
        self.calls.append(arguments)
        return self.outcome


@pytest.fixture()
def setup() -> tuple[FlaskClient, FakeGateway]:
    app = Flask(__name__)
    gateway = FakeGateway()
    app.extensions["koinon_signup_gateway"] = gateway
    app.extensions["koinon_signup_token"] = "synthetic-ingress-token"
    app.register_blueprint(signup_blueprint, url_prefix="/api/v1")
    return app.test_client(), gateway


def body(**changes: Any) -> dict[str, Any]:
    return {"version": 1, "mode": "quick", "idempotencyKey": str(uuid4()),
            "data": {"name": "Pessoa Sintética"}, "clientHash": None, **changes}


def test_requires_the_ingress_token(setup: tuple[FlaskClient, FakeGateway]) -> None:
    client, gateway = setup
    for headers in ({}, {"X-Koinon-Forms-Token": "wrong"}):
        assert client.get(f"/api/v1/public/signup/{SLUG}", headers=headers).status_code == 404
        response = client.post(f"/api/v1/public/signup/{SLUG}", json=body(), headers=headers)
        assert response.status_code == 404
    assert gateway.calls == []


@pytest.mark.parametrize("changes", [
    {"version": "1"}, {"mode": "admin"}, {"idempotencyKey": "x"}, {"data": []},
    {"clientHash": "not-a-hash"},
])
def test_rejects_malformed_bodies(
        setup: tuple[FlaskClient, FakeGateway], changes: dict[str, Any]) -> None:
    client, gateway = setup
    response = client.post(
        f"/api/v1/public/signup/{SLUG}", json=body(**changes), headers=HEADERS)
    assert response.status_code == 400
    assert gateway.calls == []


def test_limits_size_and_maps_outcomes(setup: tuple[FlaskClient, FakeGateway]) -> None:
    client, gateway = setup
    url = f"/api/v1/public/signup/{SLUG}"
    assert client.post(url, json=body(data={"name": "x" * 7000}),
                       headers=HEADERS).status_code == 413
    for outcome, status in (("accepted", 200), ("rate_limited", 429), ("unavailable", 404),
                            ("outdated", 409), ("invalid", 400)):
        gateway.outcome = outcome
        response = client.post(url, json=body(), headers=HEADERS)
        assert (response.status_code, response.json) == (status, {"outcome": outcome})
    gateway.down = True
    assert client.post(url, json=body(), headers=HEADERS).status_code == 503


def test_rejects_a_guessable_slug(setup: tuple[FlaskClient, FakeGateway]) -> None:
    client, _ = setup
    assert client.get("/api/v1/public/signup/1", headers=HEADERS).status_code == 404
