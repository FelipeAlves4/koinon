from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.domain.auth import Membership, Organization, TenantRepository
from app.domain.visitors import MonthlyVisitors, VisitorsRepository

type QueryValue = str | list[str]


class SupabaseUnavailable(RuntimeError):
    pass


class SupabaseDenied(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class Page:
    offset: int = 0
    limit: int = 100

    def __post_init__(self) -> None:
        if self.offset < 0 or not 1 <= self.limit <= 1000:
            raise ValueError("invalid pagination")


class SupabaseRestClient:
    """Supabase REST client that always uses the caller's JWT, never a service role."""

    def __init__(self, base_url: str, publishable_key: str, timeout_seconds: float = 5.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._publishable_key = publishable_key
        self._timeout_seconds = timeout_seconds

    def select(
        self,
        table: str,
        query: dict[str, QueryValue],
        token: str,
        page: Page | None = None,
        count_exact: bool = False,
    ) -> tuple[list[dict[str, object]], int | None]:
        resolved_page = page or Page()
        target = f"{self._base_url}/rest/v1/{table}?{urlencode(query, doseq=True)}"
        headers = {
            "apikey": self._publishable_key,
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            "Range": f"{resolved_page.offset}-{resolved_page.offset + resolved_page.limit - 1}",
        }
        if count_exact:
            headers["Prefer"] = "count=exact"
        try:
            request = Request(target, headers=headers, method="GET")
            with urlopen(request, timeout=self._timeout_seconds) as response:  # noqa: S310
                raw = json.loads(response.read())
                content_range = response.headers.get("Content-Range")
        except HTTPError as error:
            if error.code in {401, 403}:
                raise SupabaseDenied("supabase denied the request") from error
            raise SupabaseUnavailable("supabase request failed") from error
        except (URLError, TimeoutError, ValueError) as error:
            raise SupabaseUnavailable("supabase request unavailable") from error
        if not isinstance(raw, list) or not all(isinstance(row, dict) for row in raw):
            raise SupabaseUnavailable("supabase response was invalid")
        return raw, _content_range_count(content_range)

    def rpc(self, name: str, payload: dict[str, object], token: str) -> object:
        if name not in {"record_ai_usage", "current_identity_id"}:
            raise ValueError("unsupported RPC")
        request = Request(
            f"{self._base_url}/rest/v1/rpc/{name}",
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={"apikey": self._publishable_key, "Authorization": f"Bearer {token}",
                     "Content-Type": "application/json", "Accept": "application/json"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=self._timeout_seconds) as response:  # noqa: S310
                return json.loads(response.read())
        except HTTPError as error:
            if error.code in {401, 403}:
                raise SupabaseDenied("supabase denied the call") from error
            raise SupabaseUnavailable("supabase call failed") from error
        except (URLError, TimeoutError, ValueError) as error:
            raise SupabaseUnavailable("supabase call unavailable") from error


def _content_range_count(value: str | None) -> int | None:
    if not value or "/" not in value:
        return None
    total = value.rsplit("/", maxsplit=1)[1]
    return int(total) if total.isdigit() else None


class SupabaseTenantRepository(TenantRepository):
    def __init__(self, client: SupabaseRestClient) -> None:
        self._client = client

    def active_membership(
        self, token: str, user_id: str, organization_id: str
    ) -> Membership | None:
        rows, _ = self._client.select(
            "organization_memberships",
            {
                "select": "organization_id,user_id,role,active",
                "organization_id": f"eq.{organization_id}",
                "user_id": f"eq.{user_id}",
                "active": "eq.true",
            },
            token,
            page=Page(limit=1),
        )
        if not rows:
            return None
        row = rows[0]
        role = row.get("role")
        if not isinstance(role, str) or row.get("active") is not True:
            return None
        return Membership(organization_id=organization_id, user_id=user_id, role=role, active=True)

    def organization(self, token: str, organization_id: str) -> Organization | None:
        rows, _ = self._client.select(
            "organizations",
            {"select": "id,status", "id": f"eq.{organization_id}"},
            token,
            page=Page(limit=1),
        )
        if not rows:
            return None
        status = rows[0].get("status")
        if not isinstance(status, str):
            return None
        return Organization(organization_id=organization_id, status=status)


class SupabaseVisitorsRepository(VisitorsRepository):
    def __init__(self, client: SupabaseRestClient) -> None:
        self._client = client

    def count_new_visitors(
        self, token: str, organization_id: str, month_start: date, month_end: date
    ) -> MonthlyVisitors:
        _, count = self._client.select(
            "people",
            {
                "select": "id",
                "organization_id": f"eq.{organization_id}",
                "status": "eq.visitante",
                "created_at": [
                    f"gte.{month_start.isoformat()}",
                    f"lt.{month_end.isoformat()}",
                ],
            },
            token,
            page=Page(limit=1),
            count_exact=True,
        )
        if count is None:
            raise SupabaseUnavailable("supabase omitted an exact count")
        return MonthlyVisitors(
            organization_id=organization_id, month_start=month_start, count=count
        )
