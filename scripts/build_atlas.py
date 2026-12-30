"""Build normalized GeoJSON, PIT history snapshots, RSS feed.xml, and llms.txt."""

from __future__ import annotations

import json
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import periods
from config import (
    COUNTRY_NAME_TO_ISO3,
    COUNTRY_PROFILES,
    GEO_COUNTRIES_URL,
    STRATEGIC_NON_DC_ASSETS,
    USER_AGENT,
)


def _simplify_ring(ring: list[list[float]]) -> list[list[float]]:
    rounded = [[round(pt[0], 2), round(pt[1], 2)] for pt in ring]
    if len(rounded) >= 2 and rounded[0] != rounded[-1]:
        rounded.append(rounded[0])
    return rounded


def _simplify_geometry(geom: dict) -> dict:
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon":
        return {"type": "Polygon", "coordinates": [_simplify_ring(r) for r in coords]}
    if gtype == "MultiPolygon":
        return {
            "type": "MultiPolygon",
            "coordinates": [[_simplify_ring(r) for r in poly] for poly in coords],
        }
    return geom


def _ensure_countries_geo(cache_path: Path) -> dict:
    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8"))
    req = urllib.request.Request(GEO_COUNTRIES_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(raw), encoding="utf-8")
    return raw


def _build_rss_feed(events: list[dict], out_path: Path, as_of_ts: str) -> None:
    rss = ET.Element("rss", {"version": "2.0", "xmlns:atom": "http://www.w3.org/2005/Atom"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = "AI Power Atlas — Global Shifts & Infra Feed"
    ET.SubElement(channel, "link").text = "https://github.com/amir-h-rassafi/ai-power-atlas"
    ET.SubElement(channel, "description").text = (
        "Cited global AI shifts across population adoption, hyperscale compute, nuclear/energy grids, "
        "model research, and sovereign policy."
    )
    ET.SubElement(channel, "lastBuildDate").text = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")

    for ev in events[:40]:
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = f"[{ev['powerDriver']} · {ev['countryIso'] or 'Global'}] {ev['title']}"
        ET.SubElement(item, "link").text = str(ev["sourceUrl"])
        ET.SubElement(item, "guid", {"isPermaLink": "false"}).text = str(ev["id"])
        ET.SubElement(item, "category").text = str(ev["trendCategory"])
        ET.SubElement(item, "description").text = (
            f"{ev.get('excerpt', '')} (Source: {ev['sourceName']} | Hub: {ev['city']} | First seen: {ev.get('as_of_ts', as_of_ts)})"
        )
        try:
            dt = datetime.fromisoformat(str(ev["event_ts"]).replace("Z", "+00:00"))
            ET.SubElement(item, "pubDate").text = dt.strftime("%a, %d %b %Y %H:%M:%S +0000")
        except Exception:
            pass

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tree = ET.ElementTree(rss)
    ET.indent(tree, space="  ")
    tree.write(out_path, encoding="utf-8", xml_declaration=True)


def _build_llms_txt(out_path: Path, summary: dict) -> None:
    lines = [
        "# AI Power Atlas",
        "",
        "> Open-data world atlas tracking global AI adoption (%), compute campuses, energy infrastructure, chips, models, and sovereign policy.",
        "",
        f"Snapshot as_of_ts: {summary['as_of_ts']}",
        f"Countries with GenAI adoption telemetry: {summary['stats']['adoptionEconomies']}",
        f"Epoch AI tracked campuses: {summary['stats']['epochCampuses']} ({summary['stats']['totalTrackedMw']} MW of IT power, {summary['stats']['estimatedMw']} MW of it Epoch's own estimate)",
        f"Recent cited events: {summary['stats']['recentEvents']}",
        "",
        "## Public Machine-Readable Endpoints",
        "- `./data/stack.json`: Growth, headline metrics, supplier concentration and source freshness for each layer of the AI stack.",
        "- `./data/atlas.json`: Summary KPIs, adoption vs. compute rankings, cited daily shifts, watchlist.",
        "- `./data/countries.geojson`: 147+ countries joined with quarterly AI adoption (%) & power profiles.",
        "- `./data/assets.geojson`: Tracked AI campuses, plus power plants, chip factories and national programmes chosen by hand.",
        "- `./feed.xml`: Valid RSS 2.0 stream of recent cited AI power shifts.",
    ]
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_atlas(root: Path, adoption_data: dict, epoch_data: dict, events_data: dict) -> dict[str, object]:
    """Join all scraped datasets into static web artifacts and append today's PIT snapshot."""
    as_of_ts = str(events_data["as_of_ts"])
    today = as_of_ts[:10]

    # Map adoption records by ISO3 and normalized name
    adoption_by_iso: dict[str, dict] = {}
    adoption_by_name: dict[str, dict] = {}
    for rec in adoption_data["records"]:
        if rec.get("iso3"):
            adoption_by_iso[str(rec["iso3"])] = rec
        adoption_by_name[str(rec["economy"]).strip().lower()] = rec

    # Combine Epoch DCs + Strategic Non-DC Assets
    all_assets = [*epoch_data["campuses"], *STRATEGIC_NON_DC_ASSETS]
    mw_by_iso: dict[str, float] = {}
    campus_count_by_iso: dict[str, int] = {}
    for dc in epoch_data["campuses"]:
        iso = dc.get("iso3")
        if iso:
            mw_by_iso[iso] = mw_by_iso.get(iso, 0.0) + float(dc.get("powerMw") or 0.0)
            campus_count_by_iso[iso] = campus_count_by_iso.get(iso, 0) + 1

    events = events_data["events"]
    events_by_iso: dict[str, int] = {}
    for ev in events:
        for iso in ev.get("countries") or [ev.get("countryIso")]:
            if not iso:
                continue
            events_by_iso[iso] = events_by_iso.get(iso, 0) + 1

    keys = [q["key"] for q in adoption_data["quarters"]]  # oldest first; the newest one is what "now" means

    def use(ad: dict | None) -> dict[str, object]:
        """AI use for every survey period, and the newest under a name that never changes."""
        return {**{f"adoption_{k}": ad[k] if ad else None for k in keys}, "adoption_latest": ad[keys[-1]] if ad else None,
                "adoption_delta": ad["delta_yoy"] if ad else None}

    # Build public/data/assets.geojson
    asset_features = []
    for a in all_assets:
        props = {k: v for k, v in a.items() if k not in ("lat", "lon")}
        asset_features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [a["lon"], a["lat"]]},
                "properties": props,
            }
        )
    assets_gj = {"type": "FeatureCollection", "features": asset_features}

    # Build simplified public/data/countries.geojson
    raw_countries = _ensure_countries_geo(root / "data" / "cache" / "countries_110m.json")
    country_features = []
    country_directory: list[dict[str, object]] = []
    seen_isos: set[str] = set()

    for feat in raw_countries["features"]:
        props = feat.get("properties", {})
        raw_name = str(props.get("ADMIN") or props.get("NAME") or props.get("name") or "").strip()
        name = "United States" if raw_name == "United States of America" else raw_name
        iso3 = ""
        for key in ("ISO_A3_EH", "ADM0_A3", "ISO3166-1-Alpha-3", "ISO_A3"):
            val = str(props.get(key) or "").strip()
            if val and val != "-99":
                iso3 = val
                break
        if not iso3:
            iso3 = COUNTRY_NAME_TO_ISO3.get(raw_name.lower(), "") or COUNTRY_NAME_TO_ISO3.get(name.lower(), "")
        if iso3 == "ATA":
            continue

        ad = adoption_by_iso.get(iso3) or adoption_by_name.get(name.lower()) or adoption_by_name.get(raw_name.lower())
        prof = COUNTRY_PROFILES.get(iso3, {})
        tracked_mw = round(mw_by_iso.get(iso3, 0.0), 1)
        campuses_cnt = campus_count_by_iso.get(iso3, 0)
        ev_cnt = events_by_iso.get(iso3, 0)

        c_props = {
            "iso3": iso3 or name[:3].upper(),
            "name": name,
            **use(ad),
            "tracked_mw": tracked_mw,
            "campus_count": campuses_cnt,
            "recent_events": ev_cnt,
            "bottleneck": prof.get("bottleneck", ""),
            "programs": prof.get("programs", ""),
            "caveat": prof.get("caveat", ""),
            "tickers": prof.get("tickers", ""),
        }
        country_features.append(
            {
                "type": "Feature",
                "geometry": _simplify_geometry(feat["geometry"]),
                "properties": c_props,
            }
        )
        seen_isos.add(str(c_props["iso3"]))
        if ad or prof or tracked_mw > 0:
            country_directory.append(c_props)

    # Ensure Singapore (and any missing adoption economies) appear both on map & in directory
    micro_boxes = {
        "SGP": ("Singapore", 103.82, 1.35, 0.22),
    }
    for iso3, ad in adoption_by_iso.items():
        if iso3 in seen_isos:
            continue
        prof = COUNTRY_PROFILES.get(iso3, {})
        c_props = {
            "iso3": iso3,
            "name": str(ad["economy"]),
            **use(ad),
            "tracked_mw": round(mw_by_iso.get(iso3, 0.0), 1),
            "campus_count": campus_count_by_iso.get(iso3, 0),
            "recent_events": events_by_iso.get(iso3, 0),
            "bottleneck": prof.get("bottleneck", ""),
            "programs": prof.get("programs", ""),
            "caveat": prof.get("caveat", ""),
            "tickers": prof.get("tickers", ""),
        }
        country_directory.append(c_props)
        seen_isos.add(iso3)
        if iso3 in micro_boxes:
            _, lon, lat, d = micro_boxes[iso3]
            ring = [
                [round(lon - d, 2), round(lat - d, 2)],
                [round(lon + d, 2), round(lat - d, 2)],
                [round(lon + d, 2), round(lat + d, 2)],
                [round(lon - d, 2), round(lat + d, 2)],
                [round(lon - d, 2), round(lat - d, 2)],
            ]
            country_features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "Polygon", "coordinates": [ring]},
                    "properties": c_props,
                }
            )

    countries_gj = {"type": "FeatureCollection", "features": country_features}

    top_adoption = sorted(
        [c for c in country_directory if c["adoption_latest"] is not None],
        key=lambda x: float(x["adoption_latest"]),
        reverse=True,
    )[:15]
    top_compute = sorted(
        [c for c in country_directory if float(c["tracked_mw"]) > 0],
        key=lambda x: float(x["tracked_mw"]),
        reverse=True,
    )[:12]

    since = adoption_data.get("deltaSince") or periods.label(periods.year_before(keys) or keys[0])
    rising = max((c for c in country_directory if c["adoption_delta"] is not None), key=lambda c: float(c["adoption_delta"]), default=None)
    leaders = ", ".join(f"{c['name']} {c['adoption_latest']:.1f}%" for c in top_adoption[:3])
    use_now = f"Highest AI use: {leaders}" + (f". Fastest rise: {rising['name']}, {rising['adoption_delta']:+.1f} points since {since}" if rising else "")

    watchlist = [
        {
            "id": "wl-nuclear-ppa",
            "title": "PJM / ERCOT Baseload & Nuclear PPA Tightness",
            "trigger": "NRC restart approvals, >500 MW co-located nuclear PPAs, FERC BTM rulings",
            "tickers": "CEG, VST, TLN, NRG, CCJ, URA",
            "horizon": "Structural (1-5y)",
            "focusIso3": "USA",
        },
        {
            "id": "wl-cooling-grid",
            "title": "120kW+ Liquid Cooling & Transformer Congestion",
            "trigger": "ISO queue backlog growth, transformer lead times >150w, Blackwell racks",
            "tickers": "GEV, ETN, VRT, PWR, MOD",
            "horizon": "Medium (3-12m)",
            "focusIso3": "USA",
        },
        {
            "id": "wl-foundry-cowos",
            "title": "Leading-Edge Foundry, EUV & CoWoS Chokepoints",
            "trigger": "CoWoS wafer capacity updates, HBM4 ramps, BIS/Dutch export control rules",
            "tickers": "TSM, ASML, NVDA, AVGO, MU",
            "horizon": "Structural (1-5y)",
            "focusIso3": "TWN",
        },
        {
            "id": "wl-adoption-divergence",
            "title": "Adoption Leaders vs. Compute Builders Divergence",
            "trigger": use_now,
            "tickers": "MSFT, ORCL, GOOGL",
            "horizon": "Medium (3-12m)",
            "focusIso3": "ARE",
        },
    ]

    summary = {
        "as_of_ts": as_of_ts,
        "quarters": adoption_data["quarters"],
        "deltaSince": since,
        "stats": {
            "adoptionEconomies": sum(1 for c in country_directory if c["adoption_latest"] is not None),
            "epochCampuses": epoch_data["count"],
            "strategicNodes": len(STRATEGIC_NON_DC_ASSETS),
            "totalTrackedMw": epoch_data["totalPowerMw"],
            "estimatedMw": round(sum(float(c["powerMw"]) for c in epoch_data["campuses"] if c["stage"] == "Running, estimated"), 1),
            "recentEvents": len(events),
        },
        "topAdoption": top_adoption,
        "topCompute": top_compute,
        "countries": country_directory,
        "events": events,
        "watchlist": watchlist,
        "warnings": events_data.get("warnings", []),
    }

    pub_data = root / "public" / "data"
    pub_data.mkdir(parents=True, exist_ok=True)
    (pub_data / "countries.geojson").write_text(json.dumps(countries_gj), encoding="utf-8")
    (pub_data / "assets.geojson").write_text(json.dumps(assets_gj), encoding="utf-8")
    (pub_data / "atlas.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    # One snapshot per day; a later run on the same day replaces it, earlier days are never touched
    pit_path = root / "data" / "history" / f"{today}.json"
    pit_path.parent.mkdir(parents=True, exist_ok=True)
    pit_snapshot = {
        "as_of_ts": as_of_ts,
        "date": today,
        "stats": summary["stats"],
        "topAdoption": top_adoption,
        "topCompute": top_compute,
        "events": events,
    }
    pit_path.write_text(json.dumps(pit_snapshot, indent=2), encoding="utf-8")

    _build_rss_feed(events, root / "public" / "feed.xml", as_of_ts)
    _build_llms_txt(root / "public" / "llms.txt", summary)
    return summary
