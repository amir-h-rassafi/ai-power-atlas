"""Survey periods such as 'H1 2025' and 'Q2 2026'. New ones are found in the data, so no quarter is named in code."""

from __future__ import annotations

import re

ENDS = {"q1": "03-31", "q2": "06-30", "h1": "06-30", "q3": "09-30", "q4": "12-31", "h2": "12-31"}
KEY = re.compile(r"^(?:adoption_)?([hq][1-4])_(\d{4})$")


def key(label: str) -> str:
    """'Q2 2026' -> 'q2_2026'"""
    return label.strip().lower().replace(" ", "_")


def label(name: str) -> str:
    return name.removeprefix("adoption_").upper().replace("_", " ")


def end(name: str) -> str:
    """Last day of a period."""
    part, year = KEY.match(name).groups()  # type: ignore[union-attr]
    return f"{year}-{ENDS[part]}"


def periods(record: dict) -> list[str]:
    """The period columns of a record, oldest first."""
    return sorted((k for k in record if KEY.match(k) and k.removeprefix("adoption_")[:2] in ENDS), key=end)


def year_before(names: list[str]) -> str | None:
    """The newest period that ended at least a year before the last one."""
    last = end(names[-1])
    cut = f"{int(last[:4]) - 1}{last[4:]}"
    return next((n for n in reversed(names) if end(n) <= cut), None)
