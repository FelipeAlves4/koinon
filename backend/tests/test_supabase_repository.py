from __future__ import annotations

from app.infrastructure.supabase import Page, SupabaseRestClient, _content_range_count


def test_content_range_count_handles_synthetic_postgrest_responses():
    assert _content_range_count("0-0/37") == 37
    assert _content_range_count("*/0") == 0
    assert _content_range_count(None) is None
    assert _content_range_count("not-a-range") is None


def test_rest_client_forwards_user_token_and_repeated_postgrest_filters(monkeypatch):
    observed: dict[str, str] = {}

    class ResponseFixture:
        headers = {"Content-Range": "0-0/2"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def read(self) -> bytes:
            return b'[{"id":"synthetic"}]'

    def open_fixture(request, timeout):
        observed["url"] = request.full_url
        observed["authorization"] = request.headers["Authorization"]
        observed["apikey"] = request.headers["Apikey"]
        return ResponseFixture()

    monkeypatch.setattr("app.infrastructure.supabase.urlopen", open_fixture)
    client = SupabaseRestClient("https://supabase.test", "publishable-key")
    rows, count = client.select(
        "people",
        {"created_at": ["gte.2026-12-01", "lt.2027-01-01"]},
        "user-jwt",
        page=Page(limit=1),
        count_exact=True,
    )
    assert rows == [{"id": "synthetic"}]
    assert count == 2
    assert observed["authorization"] == "Bearer user-jwt"
    assert observed["apikey"] == "publishable-key"
    assert observed["url"].count("created_at=") == 2
