"""Scrape live AI, infrastructure, energy RSS feeds + Federal Register policy docs."""

from __future__ import annotations

import email.utils
import hashlib
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from config import FEDERAL_REGISTER_API_URL, RSS_FEEDS, USER_AGENT

STRIP_TAGS_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")

DRIVER_RULES = [
    ("ENERGY_GRID", ["nuclear", "megawatt", "gigawatt", "power grid", "grid queue", "substation", "ferc", "ercot", "pjm", "smr", "reactor", "electricity", "utility", "turbine"]),
    ("STRATEGIC_POLICY", ["export control", "tariff", "bis", "executive order", "regulation", "eu ai act", "sovereign", "chips act", "compliance", "national security", "antitrust", "governance", "treaty"]),
    ("COMPUTE_INFRA", ["data center", "datacenter", "cluster", "gpu", "blackwell", "hbm", "tsmc", "asml", "foundry", "cooling", "serving", "inference", "quantization", "tensorrt", "vllm", "fp8"]),
    ("TRENDING_USE_CASES", ["agent", "harness", "mcp", "coding", "robotics", "embodied", "clinical", "biomedical", "workflow", "deployment", "case study", "production"]),
    ("MODEL_RESEARCH", ["gpt", "gemini", "claude", "llama", "nemotron", "qwen", "deepseek", "reasoning", "reinforcement learning", "benchmark", "eval", "multimodal", "embedding"]),
]

CATEGORY_RULES = [
    ("Major Releases & Labs", ["introducing", "announcing", "launch", "gpt-", "gemini", "claude", "nemotron", "qwen", "llama", "release"]),
    ("Agent Harnesses", ["agent", "harness", "mcp", "tool use", "coding agent", "workflow", "sandbox"]),
    ("Robotics", ["robot", "embodied", "manipulation", "humanoid", "locomotion", "isaac", "vla"]),
    ("Self-Improvement & RL", ["reinforcement learning", "rlhf", "grpo", "reward", "reasoning", "test-time"]),
    ("Inference & Systems", ["inference", "kernel", "gpu", "quantization", "serving", "latency", "power", "grid", "nuclear", "data center", "datacenter", "cooling"]),
    ("Evals & Safety", ["safety", "alignment", "eval", "benchmark", "red team", "security", "export control", "regulation", "federal register"]),
    ("Multimodal & Vision", ["vision", "video", "audio", "speech", "diffusion", "image", "multimodal"]),
    ("LLM Knowledge", ["architecture", "scaling law", "attention", "moe", "rag", "embedding", "memory", "pretraining"]),
]

GEO_HINTS = [
    (["texas", "abilene", "ercot", "denton", "austin"], ("USA", "Texas (ERCOT)", 31.9686, -99.9018)),
    (["virginia", "pjm", "pennsylvania", "maryland", "ferc", "washington", "federal register"], ("USA", "US East / PJM", 38.9072, -77.0369)),
    (["california", "san francisco", "bay area", "stanford", "berkeley", "santa clara"], ("USA", "San Francisco Bay Area", 37.7749, -122.4194)),
    (["memphis", "tennessee", "colossus"], ("USA", "Memphis, US", 35.0600, -90.1500)),
    (["china", "beijing", "shanghai", "hangzhou", "alibaba", "qwen", "deepseek", "huawei", "bytedance"], ("CHN", "Beijing / Hangzhou", 39.9042, 116.4074)),
    (["taiwan", "tsmc", "cowos", "tainan", "hsinchu"], ("TWN", "Tainan / Taipei", 24.8138, 120.9675)),
    (["uae", "abu dhabi", "dubai", "g42", "stargate uae"], ("ARE", "Abu Dhabi, UAE", 24.4539, 54.3773)),
    (["saudi", "riyadh", "humain"], ("SAU", "Riyadh, Saudi Arabia", 24.7136, 46.6753)),
    (["eu ", "european union", "brussels", "eu ai act", "eurohpc"], ("BEL", "Brussels / EU", 50.8503, 4.3517)),
    (["uk", "britain", "london", "culham", "oxfordshire"], ("GBR", "London / Culham, UK", 51.5074, -0.1278)),
    (["france", "paris", "mistral"], ("FRA", "Paris, France", 48.8566, 2.3522)),
    (["netherlands", "asml", "veldhoven", "euv"], ("NLD", "Veldhoven, NL", 51.4098, 5.4106)),
    (["korea", "seoul", "sk hynix", "samsung", "hbm"], ("KOR", "Seoul / Yongin", 37.5665, 126.9780)),
    (["japan", "tokyo", "rapidus", "chitose"], ("JPN", "Tokyo / Chitose", 35.6762, 139.6503)),
    (["india", "mumbai", "bengaluru", "indiaai"], ("IND", "Mumbai / Bengaluru", 19.0760, 72.8777)),
    (["norway", "narvik", "nordic"], ("NOR", "Narvik / Oslo", 68.4385, 17.4273)),
    (["singapore"], ("SGP", "Singapore", 1.3521, 103.8198)),
    (["malaysia", "johor"], ("MYS", "Johor, Malaysia", 1.4927, 103.7414)),
]


def _sanitize_url(url: str) -> str:
    try:
        parsed = urlparse((url or "").strip())
        if parsed.scheme in ("http", "https") and parsed.netloc:
            return parsed.geturl()
    except Exception:
        pass
    return ""


def _clean_text(raw: str, max_len: int = 190) -> str:
    plain = html.unescape(STRIP_TAGS_RE.sub(" ", raw or ""))
    plain = WS_RE.sub(" ", plain).strip()
    if len(plain) > max_len:
        plain = plain[: max_len - 1].rsplit(" ", 1)[0] + "…"
    return plain


def _parse_ts(date_str: str) -> str:
    raw = (date_str or "").strip()
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        pass
    try:
        iso = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


def _classify(title: str, excerpt: str, feed: dict[str, object]) -> tuple[str, str, str, str, float, float]:
    hay = f"{title} {excerpt}".lower()
    driver = str(feed["default_driver"])
    for cand_driver, kws in DRIVER_RULES:
        if any(k in hay for k in kws):
            driver = cand_driver
            break

    cat = "Essays & Notes"
    for cand_cat, kws in CATEGORY_RULES:
        if any(k in hay for k in kws):
            cat = cand_cat
            break

    iso3 = str(feed["default_iso3"])
    city = str(feed["default_city"])
    lat = float(feed["lat"])
    lon = float(feed["lon"])
    for needles, geo in GEO_HINTS:
        if any(n in hay for n in needles):
            iso3, city, lat, lon = geo
            break

    return driver, cat, iso3, city, lat, lon


def _local_name(tag: str) -> str:
    return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()


def _child_text(el: ET.Element, *names: str) -> str:
    wanted = set(names)
    for ch in el:
        if _local_name(ch.tag) in wanted and (ch.text or "").strip():
            return ch.text.strip()
    return ""


def _fetch_single_feed(feed: dict[str, object], as_of_ts: str) -> tuple[list[dict[str, object]], str | None]:
    req = urllib.request.Request(
        str(feed["url"]),
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; AIPowerAtlas/0.1; +https://github.com/amir-h-rassafi/ai-power-atlas)",
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)
    except Exception as exc:
        return [], f"{feed['name']}: {exc}"

    root_tag = _local_name(root.tag)
    items: list[dict[str, object]] = []

    if root_tag == "feed":
        entries = [el for el in root if _local_name(el.tag) == "entry"]
    else:
        channel = next((el for el in root if _local_name(el.tag) == "channel"), root)
        entries = [el for el in channel if _local_name(el.tag) == "item"]

    for entry in entries[:12]:
        title = _clean_text(_child_text(entry, "title"), 140)
        if not title:
            continue
        link = _child_text(entry, "link")
        if not link:
            for ch in entry:
                if _local_name(ch.tag) == "link":
                    href = ch.attrib.get("href", "")
                    rel = ch.attrib.get("rel", "alternate")
                    if href and rel in ("alternate", ""):
                        link = href
                        break
        safe_url = _sanitize_url(link)
        if not safe_url:
            continue

        raw_desc = _child_text(entry, "summary", "description", "content")
        excerpt = _clean_text(raw_desc, 175)
        raw_date = _child_text(entry, "published", "updated", "pubDate", "date")
        event_ts = _parse_ts(raw_date)
        driver, cat, iso3, city, lat, lon = _classify(title, excerpt, feed)
        h = hashlib.sha256(safe_url.encode("utf-8")).digest()
        jlat = round(lat + ((h[0] / 255.0) - 0.5) * 0.24, 4)
        jlon = round(lon + ((h[1] / 255.0) - 0.5) * 0.24, 4)

        items.append(
            {
                "id": "ev-" + hashlib.md5(safe_url.encode("utf-8")).hexdigest()[:10],
                "title": title,
                "excerpt": excerpt,
                "sourceName": str(feed["name"]),
                "sourceUrl": safe_url,
                "powerDriver": driver,
                "trendCategory": cat,
                "countryIso": iso3,
                "city": city,
                "lat": jlat,
                "lon": jlon,
                "event_ts": event_ts,
                "as_of_ts": as_of_ts,
            }
        )

    return items, None


def _fetch_federal_register(as_of_ts: str) -> tuple[list[dict[str, object]], str | None]:
    req = urllib.request.Request(FEDERAL_REGISTER_API_URL, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return [], f"Federal Register API: {exc}"

    out: list[dict[str, object]] = []
    for doc in data.get("results", []):
        title = _clean_text(doc.get("title", ""), 140)
        url = _sanitize_url(doc.get("html_url", ""))
        if not title or not url:
            continue
        abstract = _clean_text(doc.get("abstract") or "", 175)
        pub_date = (doc.get("publication_date") or "")[:10]
        event_ts = f"{pub_date}T12:00:00+00:00" if pub_date else as_of_ts
        out.append(
            {
                "id": "fr-" + hashlib.md5(url.encode("utf-8")).hexdigest()[:10],
                "title": title,
                "excerpt": abstract or "Federal Register AI, semiconductor, or energy rule notice.",
                "sourceName": "Federal Register",
                "sourceUrl": url,
                "powerDriver": "STRATEGIC_POLICY",
                "trendCategory": "Evals & Safety",
                "countryIso": "USA",
                "city": "Washington DC, US",
                "lat": 38.8951,
                "lon": -77.0364,
                "event_ts": event_ts,
                "as_of_ts": as_of_ts,
            }
        )
    return out, None


def scrape_events(out_path: Path, as_of_ts: str) -> dict[str, object]:
    """Fetch curated RSS feeds and Federal Register notices concurrently."""
    all_items: list[dict[str, object]] = []
    warnings: list[str] = []

    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(_fetch_single_feed, feed, as_of_ts) for feed in RSS_FEEDS]
        fr_future = pool.submit(_fetch_federal_register, as_of_ts)
        for fut in as_completed([*futures, fr_future]):
            items, err = fut.result()
            all_items.extend(items)
            if err:
                warnings.append(err)

    # Deduplicate by sourceUrl and sort newest first by event_ts
    seen: set[str] = set()
    unique: list[dict[str, object]] = []
    for item in sorted(all_items, key=lambda x: str(x["event_ts"]), reverse=True):
        u = str(item["sourceUrl"])
        if u in seen:
            continue
        seen.add(u)
        unique.append(item)

    # Guarantee balanced coverage across all 5 drivers (keep up to 8 policy/FR items even if slightly older)
    top_slice = unique[:80]
    top_ids = {str(x["id"]) for x in top_slice}
    policy_extra = [x for x in unique if x["powerDriver"] == "STRATEGIC_POLICY" and str(x["id"]) not in top_ids][:6]
    combined = sorted([*top_slice, *policy_extra], key=lambda x: str(x["event_ts"]), reverse=True)[:85]

    payload = {
        "as_of_ts": as_of_ts,
        "count": len(combined),
        "warnings": warnings,
        "events": combined,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
