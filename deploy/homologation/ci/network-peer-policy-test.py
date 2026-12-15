#!/usr/bin/env python3
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).resolve().parents[1] / "network-peer-policy.py"
SPEC = importlib.util.spec_from_file_location("network_peer_policy", MODULE_PATH)
assert SPEC and SPEC.loader
policy = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(policy)


def evolution() -> dict:
    return [{
        "Config": {
            "Image": "docker.io/evoapicloud/evolution-api@sha256:" + "a" * 64,
            "Labels": {
                "com.docker.compose.project": "salmo23-evolution-hml",
                "com.docker.compose.service": "evolution",
            },
        },
        "HostConfig": {"PortBindings": {}},
        "State": {"Status": "running"},
        "NetworkSettings": {
            "Networks": {name: {} for name in policy.NETWORKS},
        },
    }]


class NetworkPeerPolicyTests(unittest.TestCase):
    def test_approves_only_the_isolated_evolution_peer(self) -> None:
        self.assertTrue(policy.approved_peer(
            "koinon-hml_wa-lab", "salmo23-evolution-hml-evolution-1", evolution()
        ))

    def test_rejects_an_unrelated_network_or_container(self) -> None:
        self.assertFalse(policy.approved_peer(
            "koinon-hml_data", "salmo23-evolution-hml-evolution-1", evolution()
        ))
        self.assertFalse(policy.approved_peer(
            "koinon-hml_wa-lab", "unrelated-container", evolution()
        ))

    def test_rejects_multiple_foreign_containers(self) -> None:
        self.assertFalse(policy.approved_peer(
            "koinon-hml_wa-lab", "salmo23-evolution-hml-evolution-1",
            evolution() * 2,
        ))

    def test_rejects_wrong_compose_owner_or_service(self) -> None:
        for key, value in (
            ("com.docker.compose.project", "another-project"),
            ("com.docker.compose.service", "proxy"),
        ):
            item = evolution()
            item[0]["Config"]["Labels"][key] = value
            self.assertFalse(policy.approved_peer(
                "koinon-hml_wa-lab", "salmo23-evolution-hml-evolution-1", item
            ))

    def test_rejects_published_ports_unpinned_image_or_extra_network(self) -> None:
        mutations = (
            lambda c: c[0]["HostConfig"].update({"PortBindings": {"8080/tcp": [{}]}}),
            lambda c: c[0]["Config"].update({"Image": "evoapicloud/evolution-api:2.3.8"}),
            lambda c: c[0]["NetworkSettings"]["Networks"].update({"public-egress": {}}),
        )
        for mutate in mutations:
            item = evolution()
            mutate(item)
            self.assertFalse(policy.approved_peer(
                "koinon-hml_wa-lab", "salmo23-evolution-hml-evolution-1", item
            ))

    def test_rejects_stopped_peer(self) -> None:
        item = evolution()
        item[0]["State"]["Status"] = "exited"
        self.assertFalse(policy.approved_peer(
            "koinon-hml_wa-lab", "salmo23-evolution-hml-evolution-1", item
        ))


if __name__ == "__main__":
    unittest.main()
