"""Keeps campus forecasts from turning into facts when their date passes.

Epoch AI dates every step of a campus, including steps that have not happened. Its "current power" follows the same dates,
so on the day a planned step falls due, capacity appears although nobody has seen it. We therefore remember each step
we saw while it was still in the future. After its date it is "due", and counts as running only once Epoch has changed that
step or recorded a later one that we never saw as a forecast.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

LEDGER = Path(__file__).resolve().parent.parent / "data" / "stack" / "forecasts.json"


# Epoch words an inference differently from an observation; both pages keep that difference.
ESTIMATE = re.compile(r"\b(we think|we assume|assum\w+|estimat\w+|project(?:ed|ion)|expect\w*|likely|probably|on track|should be)\b", re.I)


def estimated(status: str) -> bool | None:
    """True if Epoch words a step as its own estimate, None if it says nothing."""
    text = (status or "").strip()
    return bool(ESTIMATE.search(re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text))) if text else None


def fingerprint(status: str) -> str:
    return hashlib.sha1(" ".join((status or "").split()).encode("utf-8")).hexdigest()[:10]


def _state(row: dict) -> list:
    return [round(float(row["it"] or 0), 1), row["mark"]]


def load(path: Path = LEDGER) -> dict[str, list]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def remember(rows: list[dict], today: str, ledger: dict[str, list]) -> dict[str, list]:
    """Add or refresh every step dated after today. Steps already due keep the last state we saw before their date."""
    ahead = {f"{r['dc']}|{r['date']}": _state(r) for r in rows if r["date"] > today}
    kept = {k: v for k, v in ledger.items() if k.rsplit("|", 1)[1] <= today}
    return dict(sorted({**kept, **ahead}.items()))


def save(ledger: dict[str, list], path: Path = LEDGER) -> None:
    path.write_text(json.dumps(ledger, indent=0, ensure_ascii=False) + "\n", encoding="utf-8")


def settle(rows: list[dict], today: str, ledger: dict[str, list]) -> tuple[list[dict], list[dict]]:
    """Split the steps dated up to today into (running, due but not confirmed)."""
    by_site: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        if r["date"] and r["date"] <= today:
            by_site[r["dc"]].append(r)
    ran, due = [], []
    for steps in by_site.values():
        reviewed = False
        for r in sorted(steps, key=lambda r: r["date"], reverse=True):
            unchanged = ledger.get(f"{r['dc']}|{r['date']}") == _state(r)
            if unchanged and not reviewed:
                due.append(r)
            else:
                reviewed = True
                ran.append(r)
    return ran, due
