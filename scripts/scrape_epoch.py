"""Scrape Epoch AI Frontier Data Centers ZIP (campuses + historical MW timelines)."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from config import (
    COUNTRY_CENTROIDS,
    COUNTRY_NAME_TO_ISO3,
    EPOCH_DATACENTERS_ZIP_URL,
    EPOCH_LOCATION_RULES,
    EPOCH_PLACE_OVERRIDES,
    US_STATES,
)
from forecasts import estimated, fingerprint, load, remember, save, settle
from net import get


def _float_or_none(val: str) -> float | None:
    s = (val or "").strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _clean_tag_list(val: str) -> str:
    if not val:
        return ""
    parts = [p.split("#")[0].strip() for p in val.split(",")]
    return ", ".join(p for p in parts if p)


def certainty(val: str) -> str | None:
    """How sure Epoch is of the first name in an owner or user list: None when confident or unmarked."""
    tag = re.search(r"#(\w+)", (val or "").split(",")[0])
    return tag[1].lower() if tag and tag[1].lower() in ("likely", "speculative") else None


def _named(val: str) -> str:
    """Names with Epoch's doubt kept: 'Google, Meta (speculative)'."""
    parts = [(_clean_tag_list(p), certainty(p)) for p in (val or "").split(",")]
    return ", ".join(n + (f" ({c})" if c else "") for n, c in parts if n)


def _deterministic_jitter(name: str, scale: float = 0.08) -> tuple[float, float]:
    h = hashlib.sha256(name.encode("utf-8")).digest()
    dlat = ((h[0] / 255.0) - 0.5) * 2.0 * scale
    dlon = ((h[1] / 255.0) - 0.5) * 2.0 * scale
    return round(dlat, 4), round(dlon, 4)


def _state(address: str) -> str | None:
    """US state in an address: 'OH 43130', a trailing ', TX', or the full name."""
    codes = [a or b for a, b in re.findall(r"\b([A-Z]{2})[, ]+\d{5}\b|,\s*([A-Z]{2})\s*(?:,|$)", address)]
    known = [c for c in codes if c in US_STATES]
    if known:
        return known[-1]
    # Longest name first, so West Virginia is not read as Virginia.
    names = sorted(US_STATES, key=lambda c: -len(US_STATES[c][0]))
    return next((c for c in names if re.search(rf"\b{US_STATES[c][0]}\b", address, re.I)), None)


def geocode_campus(name: str, country: str, address: str, cache: dict[str, dict]) -> dict[str, object]:
    """Resolve deterministic city/campus coordinates without external rate-limit bottlenecks."""
    if name in EPOCH_PLACE_OVERRIDES:
        city, lat, lon = EPOCH_PLACE_OVERRIDES[name]
        cache[name] = {"city": city, "lat": lat, "lon": lon, "precision": "city"}
        return cache[name]
    hay, state = f"{name} {address} {country}".lower(), _state(address) if country == "United States" else None
    for needle, city_label, lat, lon in EPOCH_LOCATION_RULES:
        label_state = re.search(r", ([A-Z]{2})$", city_label)
        if state and label_state and label_state[1] != state:
            continue
        if re.search(rf"(?<!\w){re.escape(needle)}(?!\w)", hay):
            dlat, dlon = _deterministic_jitter(name, 0.06)
            coords = {
                "city": city_label,
                "lat": round(lat + dlat, 4),
                "lon": round(lon + dlon, 4),
                "precision": "city",
            }
            cache[name] = coords
            return coords

    if state:
        label, lat, lon = US_STATES[state]
        dlat, dlon = _deterministic_jitter(name, 0.3)
        cache[name] = {"city": f"{label}, US", "lat": round(lat + dlat, 4), "lon": round(lon + dlon, 4), "precision": "state"}
        return cache[name]

    base_lat, base_lon = COUNTRY_CENTROIDS.get(country, (20.0, 0.0))
    dlat, dlon = _deterministic_jitter(name, 0.45)
    coords = {
        "city": country or "Unknown",
        "lat": round(base_lat + dlat, 4),
        "lon": round(base_lon + dlon, 4),
        "precision": "country",
    }
    cache[name] = coords
    return coords


def plain(text: str) -> str:
    """Markdown links read as their words."""
    return re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)


def scrape_epoch(out_path: Path, cache_path: Path) -> dict[str, object]:
    """Fetch Epoch AI data_centers.zip (CC BY 4.0) and parse campuses + MW timelines."""
    zip_bytes = get(EPOCH_DATACENTERS_ZIP_URL, timeout=30)

    cache: dict[str, dict] = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            cache = {}

    ledger, today = load(), datetime.now(timezone.utc).date().isoformat()
    raw: list[dict[str, str]] = []
    timelines_by_dc: dict[str, list[dict[str, object]]] = defaultdict(list)

    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        with zf.open("data_center_timelines.csv") as tf:
            t_reader = csv.DictReader(io.TextIOWrapper(tf, encoding="utf-8-sig"))
            for row in t_reader:
                dc_name = (row.get("Data center") or "").strip()
                if not dc_name:
                    continue
                # IT power, like the current figure below, so a campus reads the same everywhere.
                it = _float_or_none(row.get("IT power (MW)", ""))
                mw = it if it is not None else _float_or_none(row.get("Power (MW)", ""))
                h100 = _float_or_none(row.get("H100 equivalents", ""))
                date = (row.get("Date") or "").strip()
                status = (row.get("Construction status") or "").strip()
                if date:
                    raw.append({"dc": dc_name, "date": date, "it": row.get("IT power (MW)") or "0", "mark": fingerprint(row.get("Construction status") or ""),
                                "h100e": row.get("H100 equivalents") or "", "capex": row.get("Total capital cost (2025 USD billions)") or ""})
                    timelines_by_dc[dc_name].append(
                        {
                            "date": date,
                            "powerMw": round(mw, 1) if mw is not None else None,
                            "h100e": round(h100) if h100 is not None else None,
                            "status": plain(status),
                        }
                    )

        # Steps we only ever saw as forecasts do not count as running when their date passes.
        ledger = remember(raw, today, ledger)
        save(ledger)
        ran, due = settle(raw, today, ledger)
        latest = {r["dc"]: r for r in sorted(ran, key=lambda r: r["date"])}
        late = {(r["dc"], r["date"]) for r in due}
        campuses: list[dict[str, object]] = []
        with zf.open("data_centers.csv") as df:
            d_reader = csv.DictReader(io.TextIOWrapper(df, encoding="utf-8-sig"))
            for row in d_reader:
                name = (row.get("Name") or "").strip()
                if not name:
                    continue
                country = (row.get("Country") or "").strip()
                address = (row.get("Address") or "").strip()
                iso3 = COUNTRY_NAME_TO_ISO3.get(country.lower())
                geo = geocode_campus(name, country, address, cache)
                step = latest.get(name, {})
                mw = _float_or_none(step.get("it", "")) or 0.0
                h100 = _float_or_none(step.get("h100e", "")) or 0.0
                capex = _float_or_none(step.get("capex", ""))

                tl = sorted(timelines_by_dc.get(name, []), key=lambda x: str(x["date"]))
                for entry in tl:
                    entry["state"] = "planned" if str(entry["date"]) > today else "due" if (name, entry["date"]) in late else "past"
                now = next((x for x in reversed(tl) if x["state"] == "past" and x["status"]), None)

                campuses.append(
                    {
                        "id": "dc-" + hashlib.md5(name.encode("utf-8")).hexdigest()[:10],
                        "name": name,
                        "assetClass": "COMPUTE_INFRA",
                        "subType": "AI Training / Hyperscale Campus",
                        "country": country,
                        "iso3": iso3,
                        "city": geo["city"],
                        "address": address,
                        "lat": geo["lat"],
                        "lon": geo["lon"],
                        "precision": geo["precision"],
                        "powerMw": round(mw, 1),
                        "h100e": round(h100),
                        "capexUsdB": round(capex, 2) if capex is not None else None,
                        "operator": _clean_tag_list(row.get("Owner", "")) or _clean_tag_list(row.get("Users", "")),
                        "operatorCertainty": certainty(row.get("Owner", "") if _clean_tag_list(row.get("Owner", "")) else row.get("Users", "")),
                        "users": _named(row.get("Users", "")),
                        "chipTypes": _clean_tag_list(row.get("Current chip types", "")),
                        "energyPartners": _clean_tag_list(row.get("Energy companies", "")),
                        "stage": ("Running, estimated" if now and estimated(str(now["status"])) else "Running") if mw else "Not running yet",
                        "statusText": now["status"] if now else "",
                        "statusDate": now["date"] if now else "",
                        "sourceUrl": "https://epoch.ai/data/data-centers",
                        "timeline": tl,
                    }
                )

    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(cache, indent=2, sort_keys=True), encoding="utf-8")

    payload = {
        "source": "Epoch AI Frontier Data Centers (CC BY 4.0)",
        "sourceUrl": EPOCH_DATACENTERS_ZIP_URL,
        "count": len(campuses),
        "totalPowerMw": round(sum(float(c["powerMw"]) for c in campuses), 1),
        "campuses": campuses,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
