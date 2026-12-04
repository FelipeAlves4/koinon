from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Protocol


@dataclass(frozen=True, slots=True)
class MonthlyVisitors:
    organization_id: str
    month_start: date
    count: int


class VisitorsRepository(Protocol):
    def count_new_visitors(
        self, token: str, organization_id: str, month_start: date, month_end: date
    ) -> MonthlyVisitors: ...
