"""Scrape country-level working-age GenAI population adoption from Microsoft AI Diffusion."""

from __future__ import annotations

import csv
import io
import json
import urllib.request
from pathlib import Path

from config import COUNTRY_NAME_TO_ISO3, MICROSOFT_ADOPTION_CSV_URL, USER_AGENT


def parse_pct(val: str) -> float | None:
    s = (val or "").strip().rstrip("%").strip()
    if not s:
        return None
    try:
        return round(float(s), 2)
    except ValueError:
        return None


def scrape_adoption(out_path: Path) -> dict[str, object]:
    """Download and normalize all 147 economies from Microsoft AI Diffusion CSV."""
    req = urllib.request.Request(
        MICROSOFT_ADOPTION_CSV_URL,
        headers={"User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = resp.read()

    # Official CSV contains cp1252 punctuation bytes (e.g. 0x9f); fall back cleanly
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")

    reader = csv.DictReader(io.StringIO(text))
    records: list[dict[str, object]] = []
    for row in reader:
        econ = (row.get("Economy") or "").strip()
        if not econ:
            continue
        h1_2025 = parse_pct(row.get("H1 2025 AI Diffusion", ""))
        h2_2025 = parse_pct(row.get("H2 2025 AI Diffusion", ""))
        q1_2026 = parse_pct(row.get("Q1 2026 AI Diffusion", ""))
        q2_2026 = parse_pct(row.get("Q2 2026 AI Diffusion", ""))
        delta = (
            round(q2_2026 - h1_2025, 2)
            if q2_2026 is not None and h1_2025 is not None
            else None
        )
        iso3 = COUNTRY_NAME_TO_ISO3.get(econ.lower())
        records.append(
            {
                "economy": econ,
                "iso3": iso3,
                "h1_2025": h1_2025,
                "h2_2025": h2_2025,
                "q1_2026": q1_2026,
                "q2_2026": q2_2026,
                "delta_yoy": delta,
            }
        )

    payload = {
        "source": "Microsoft AI Economy Institute — AI Diffusion Q2 2026",
        "sourceUrl": MICROSOFT_ADOPTION_CSV_URL,
        "quarters": [
            {"key": "h1_2025", "label": "H1 2025"},
            {"key": "h2_2025", "label": "H2 2025"},
            {"key": "q1_2026", "label": "Q1 2026"},
            {"key": "q2_2026", "label": "Q2 2026"},
        ],
        "count": len(records),
        "records": records,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
