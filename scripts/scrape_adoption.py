"""Scrape country-level working-age GenAI population adoption from Microsoft AI Diffusion."""

from __future__ import annotations

import csv
import io
import json
import re
from pathlib import Path

import periods
from config import COUNTRY_NAME_TO_ISO3, MICROSOFT_ADOPTION_CSV_URL, MICROSOFT_ADOPTION_LIST_URL
from net import get

FILE = re.compile(r"^AI_Diffusion_([HQ][1-4])_?(\d{4}).*\.csv$", re.I)
COLUMN = re.compile(r"^((?:H[12]|Q[1-4]) \d{4}) AI Diffusion$", re.I)


def parse_pct(val: str) -> float | None:
    s = (val or "").strip().rstrip("%").strip()
    if not s:
        return None
    try:
        return round(float(s), 2)
    except ValueError:
        return None


def newest_file(names: list[str]) -> str | None:
    """The file for the latest period. For one period, a corrected '_Update' file comes after the first one."""
    found = [(periods.end(f"{m[1].lower()}_{m[2]}"), "update" in n.lower(), n) for n in names if (m := FILE.match(n))]
    return max(found)[2] if found else None


def source_url() -> str:
    """Microsoft names each file after its quarter, so look for the newest instead of naming one here.

    If the list cannot be read, the last file we knew is used; run_pipeline refuses it if it is older than what we have."""
    try:
        name = newest_file([f["name"] for f in json.loads(get(MICROSOFT_ADOPTION_LIST_URL, timeout=20))])
    except Exception as exc:  # noqa: BLE001
        print(f"   ! Microsoft file list: {exc}")
        name = None
    return f"{MICROSOFT_ADOPTION_CSV_URL.rsplit('/', 1)[0]}/{name}" if name else MICROSOFT_ADOPTION_CSV_URL


def parse(text: str) -> tuple[list[str], list[dict[str, object]]]:
    """Every survey period in the table, oldest first, and one record for each economy."""
    reader = csv.DictReader(io.StringIO(text))
    columns = {periods.key(m[1]): c for c in reader.fieldnames or [] if (m := COLUMN.match(c.strip()))}
    if not columns:
        raise ValueError("no 'AI Diffusion' columns in the file")
    keys = periods.periods(columns)
    before = periods.year_before(keys)
    records: list[dict[str, object]] = []
    for row in reader:
        econ = (row.get("Economy") or "").strip()
        if not econ:
            continue
        values = {k: parse_pct(row.get(columns[k], "")) for k in keys}
        now, then = values[keys[-1]], values[before] if before else None
        records.append({"economy": econ, "iso3": COUNTRY_NAME_TO_ISO3.get(econ.lower()), **values,
                        "delta_yoy": round(now - then, 2) if now is not None and then is not None else None})
    return keys, records


def scrape_adoption(out_path: Path) -> dict[str, object]:
    """Download and normalize every economy in the newest Microsoft AI Diffusion CSV."""
    url = source_url()
    raw = get(url, timeout=25)
    # Official CSV contains cp1252 punctuation bytes (e.g. 0x9f); fall back cleanly
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
    keys, records = parse(text)
    before = periods.year_before(keys)
    payload = {
        "source": f"Microsoft AI Economy Institute — AI Diffusion {periods.label(keys[-1])}",
        "sourceUrl": url,
        "quarters": [{"key": k, "label": periods.label(k)} for k in keys],
        "deltaSince": periods.label(before) if before else None,
        "count": len(records),
        "records": records,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
