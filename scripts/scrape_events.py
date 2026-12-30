"""Scrape live AI, infrastructure, energy RSS feeds + Federal Register policy docs."""

from __future__ import annotations

import email.utils
import gzip
import hashlib
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, urlparse

from config import FEDERAL_REGISTER_API_URL, FEDERAL_REGISTER_QUERIES, FEDERAL_REGISTER_TERM, RSS_FEEDS, US_STATES
from net import get

MAX_PLACELESS = 25
RULE_DAYS = 120  # how far back to look for US rules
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
    (["china", "chinese", "beijing", "shanghai", "hangzhou", "alibaba", "qwen", "deepseek", "huawei", "bytedance"], ("CHN", "Beijing / Hangzhou", 39.9042, 116.4074)),
    (["taiwan", "taiwanese", "tsmc", "cowos", "tainan", "hsinchu"], ("TWN", "Tainan / Taipei", 24.8138, 120.9675)),
    (["uae", "abu dhabi", "dubai", "g42", "stargate uae"], ("ARE", "Abu Dhabi, UAE", 24.4539, 54.3773)),
    (["saudi", "riyadh", "humain"], ("SAU", "Riyadh, Saudi Arabia", 24.7136, 46.6753)),
    (["eu", "european union", "brussels", "eu ai act", "eurohpc"], ("BEL", "Brussels / EU", 50.8503, 4.3517)),
    (["uk", "britain", "british", "scotland", "england", "london", "culham", "oxfordshire"], ("GBR", "London / Culham, UK", 51.5074, -0.1278)),
    (["france", "french", "paris", "mistral"], ("FRA", "Paris, France", 48.8566, 2.3522)),
    (["netherlands", "dutch", "asml", "veldhoven", "euv"], ("NLD", "Veldhoven, NL", 51.4098, 5.4106)),
    (["korea", "korean", "seoul", "sk hynix", "samsung", "hbm"], ("KOR", "Seoul / Yongin", 37.5665, 126.9780)),
    (["japan", "japanese", "tokyo", "rapidus", "chitose"], ("JPN", "Tokyo / Chitose", 35.6762, 139.6503)),
    (["india", "indian", "mumbai", "bengaluru", "indiaai"], ("IND", "Mumbai / Bengaluru", 19.0760, 72.8777)),
    (["norway", "narvik", "nordic"], ("NOR", "Narvik / Oslo", 68.4385, 17.4273)),
    (["singapore"], ("SGP", "Singapore", 1.3521, 103.8198)),
    (["malaysia", "johor"], ("MYS", "Johor, Malaysia", 1.4927, 103.7414)),
    (["germany", "german", "berlin", "munich"], ("DEU", "Berlin, Germany", 52.52, 13.405)),
    (["sweden", "swedish", "stockholm"], ("SWE", "Stockholm, Sweden", 59.3293, 18.0686)),
    (["switzerland", "swiss", "zurich"], ("CHE", "Zurich, Switzerland", 47.3769, 8.5417)),
    (["israel", "israeli", "tel aviv"], ("ISR", "Tel Aviv, Israel", 32.0853, 34.7818)),
    (["spain", "spanish", "madrid", "barcelona"], ("ESP", "Madrid, Spain", 40.4168, -3.7038)),
    (["italy", "italian", "milan", "rome"], ("ITA", "Milan, Italy", 45.4642, 9.19)),
    (["indonesia", "jakarta"], ("IDN", "Jakarta, Indonesia", -6.2088, 106.8456)),
    (["vietnam", "hanoi"], ("VNM", "Hanoi, Vietnam", 21.0278, 105.8342)),
    (["brazil", "brazilian", "sao paulo", "são paulo"], ("BRA", "São Paulo, Brazil", -23.5505, -46.6333)),
    (["mexico", "mexican"], ("MEX", "Mexico City, Mexico", 19.4326, -99.1332)),
    (["nigeria", "nigerian", "lagos"], ("NGA", "Lagos, Nigeria", 6.5244, 3.3792)),
    (["kenya", "kenyan", "nairobi"], ("KEN", "Nairobi, Kenya", -1.2921, 36.8219)),
    (["south africa", "johannesburg"], ("ZAF", "Johannesburg, South Africa", -26.2041, 28.0473)),
    (["australia", "australian", "sydney", "melbourne"], ("AUS", "Sydney, Australia", -33.8688, 151.2093)),
    (["finland", "finnish", "helsinki"], ("FIN", "Helsinki, Finland", 60.1699, 24.9384)),
    (["ireland", "irish", "dublin"], ("IRL", "Dublin, Ireland", 53.3498, -6.2603)),
    (["denmark", "danish", "copenhagen"], ("DNK", "Copenhagen, Denmark", 55.6761, 12.5683)),
    (["poland", "polish", "warsaw"], ("POL", "Warsaw, Poland", 52.2297, 21.0122)),
    (["portugal", "portuguese", "lisbon", "sines"], ("PRT", "Lisbon, Portugal", 38.7223, -9.1393)),
    (["ukraine", "ukrainian", "kyiv"], ("UKR", "Kyiv, Ukraine", 50.4501, 30.5234)),
    (["russia", "russian", "moscow", "rosatom"], ("RUS", "Moscow, Russia", 55.7558, 37.6173)),
    (["turkey", "türkiye", "turkish", "istanbul"], ("TUR", "Istanbul, Türkiye", 41.0082, 28.9784)),
    (["thailand", "thai", "bangkok"], ("THA", "Bangkok, Thailand", 13.7563, 100.5018)),
    (["philippines", "filipino", "manila"], ("PHL", "Manila, Philippines", 14.5995, 120.9842)),
    (["pakistan", "karachi", "lahore"], ("PAK", "Karachi, Pakistan", 24.8607, 67.0011)),
    (["bangladesh", "dhaka"], ("BGD", "Dhaka, Bangladesh", 23.8103, 90.4125)),
    (["argentina", "buenos aires"], ("ARG", "Buenos Aires, Argentina", -34.6037, -58.3816)),
    (["chile", "chilean", "santiago"], ("CHL", "Santiago, Chile", -33.4489, -70.6693)),
    (["egypt", "egyptian", "cairo"], ("EGY", "Cairo, Egypt", 30.0444, 31.2357)),
    (["qatar", "doha"], ("QAT", "Doha, Qatar", 25.2854, 51.531)),
    (["canada", "canadian", "toronto", "montreal"], ("CAN", "Toronto, Canada", 43.6532, -79.3832)),
]

# US states come after the places above, so "Texas" keeps its own pin. Washington is left to the capital.
GEO_HINTS += [([name.lower()], ("USA", f"{name}, US", lat, lon)) for code, (name, lat, lon) in US_STATES.items() if code != "WA"]
NOWHERE = ("", "Global", None, None)
AMERICA = ("USA", "United States", 39.8, -98.6)

ON_TOPIC = ["ai", "artificial intelligence", "chip", "semiconductor", "gpu", "robot", "robotic", "humanoid", "data center", "data centre", "datacenter", "chatbot", "llm", "language model",
            "machine learning", "nvidia", "openai", "anthropic", "chatgpt", "claude", "gemini", "deepseek", "robotaxi", "hyperscaler", "supercomputer", "supercomputing", "coreweave", "tsmc", "asml", "hbm", "foundry"]
# Words that mark a presidential or energy document as relevant even if it does not say "AI".
RULE_TOPIC = [*ON_TOPIC, "super intelligence", "superintelligence", "advanced computing", "polysilicon", "bulk-power system", "large load"]


def _says(text: str, words: list[str]) -> bool:
    """True if the text holds one of these words. Short words must stand alone, so 'uk' is not found in 'Fukushima'."""
    return any(re.search(rf"\b{re.escape(w)}" + (r"(?:s|es)?\b" if len(w) <= 5 and w[-1].isalnum() else ""), text) for w in words)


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


def _parse_ts(date_str: str) -> str | None:
    """The publication time in UTC, or None: a story without a date must not pass as new."""
    raw = (date_str or "").strip()
    if not raw:
        return None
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
        return None


def _find(text: str, words: list[str]) -> int | None:
    """Where the first of these words stands in the text, by the same rule as _says."""
    spots = [m.start() for w in words if (m := re.search(rf"\b{re.escape(w)}" + (r"(?:s|es)?\b" if len(w) <= 5 and w[-1].isalnum() else ""), text))]
    return min(spots, default=None)


def _places(title: str, excerpt: str) -> list[tuple[str, str, float, float]]:
    """Places a story names, one per country: those in the title first, each in the order they appear."""
    out: dict[str, tuple[str, str, float, float]] = {}
    for text in (title, excerpt):
        found = sorted(((at, i) for i, (needles, _) in enumerate(GEO_HINTS) if (at := _find(text.lower(), needles)) is not None))
        for _, i in found:
            out.setdefault(GEO_HINTS[i][1][0], GEO_HINTS[i][1])
        # Case matters here: "us" is also a word.
        if re.search(r"(?<!outside the )(?:\bU\.S\.|\bUSA?\b|\bUnited States\b)", text):
            out.setdefault("USA", AMERICA)
    return list(out.values())


def _classify(title: str, excerpt: str, feed: dict[str, object]) -> tuple[str, str, list[tuple]] | None:
    """What a story is about and the places it names. None for an advert, or if a general publication's story is off topic.

    A personal blog must name the topic in its title: most of its posts are about other things."""
    hay = f"{title} {excerpt}".lower()
    if title.lower().startswith("sponsored") or feed.get("general") and not _says(title.lower() if feed.get("personal") else hay, ON_TOPIC):
        return None
    driver = next((d for d, kws in DRIVER_RULES if _says(hay, kws)), str(feed["default_driver"]))
    cat = next((c for c, kws in CATEGORY_RULES if _says(hay, kws)), "Essays & Notes")
    home = (feed["default_iso3"], feed["default_city"], feed["lat"], feed["lon"]) if feed.get("default_iso3") else NOWHERE
    return driver, cat, _places(title, excerpt) or [home]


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
        if xml_bytes[:2] == b"\x1f\x8b":  # some servers compress without being asked
            xml_bytes = gzip.decompress(xml_bytes)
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

    for entry in entries[:30 if feed.get("general") else 12]:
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
        raw_date = _child_text(entry, "published", "updated", "pubdate", "date")
        event_ts = _parse_ts(raw_date)
        found = _classify(title, excerpt, feed)
        if event_ts is None or found is None:
            continue
        driver, cat, places = found
        iso3, city, lat, lon = places[0]
        h = hashlib.sha256(safe_url.encode("utf-8")).digest()
        jlat = None if lat is None else round(lat + ((h[0] / 255.0) - 0.5) * 0.24, 4)
        jlon = None if lon is None else round(lon + ((h[1] / 255.0) - 0.5) * 0.24, 4)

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
                "countries": [p[0] for p in places if p[0]],
                "city": city,
                "lat": jlat,
                "lon": jlon,
                "event_ts": event_ts,
                "as_of_ts": as_of_ts,
            }
        )

    return items, None


def _fetch_federal_register(as_of_ts: str) -> tuple[list[dict[str, object]], str | None]:
    """New US rules and notices on chips, AI and power for it, newest first."""
    since = (datetime.fromisoformat(as_of_ts) - timedelta(days=RULE_DAYS)).date().isoformat()
    base = {"per_page": 40, "order": "newest", "conditions[term]": FEDERAL_REGISTER_TERM, "conditions[publication_date][gte]": since,
            "fields[]": ["title", "abstract", "html_url", "publication_date"]}
    out: dict[str, dict[str, object]] = {}
    errors = []
    for query in FEDERAL_REGISTER_QUERIES:
        wanted = {k: v for k, v in query.items() if k != "topic"}
        try:
            docs = json.loads(get(f"{FEDERAL_REGISTER_API_URL}?{urlencode({**base, **wanted}, doseq=True)}", timeout=20)).get("results") or []
        except Exception as exc:  # noqa: BLE001  one failed query must not lose the others
            errors.append(str(exc))
            continue
        for doc in docs:
            title, abstract = _clean_text(doc.get("title") or "", 140), _clean_text(doc.get("abstract") or "", 175)
            url, day = _sanitize_url(doc.get("html_url") or ""), (doc.get("publication_date") or "")[:10]
            if not title or not url or not day:
                continue
            if query.get("topic") and not _says(f"{title} {doc.get('abstract') or ''}".lower(), RULE_TOPIC):
                continue
            rule = {
                "id": "fr-" + hashlib.md5(url.encode("utf-8")).hexdigest()[:10],
                "title": title,
                "excerpt": abstract,
                "sourceName": "Federal Register",
                "sourceUrl": url,
                "powerDriver": "STRATEGIC_POLICY",
                "trendCategory": "Evals & Safety",
                "countryIso": "USA",
                "countries": ["USA"],
                "city": "Washington DC, US",
                "lat": 38.8951,
                "lon": -77.0364,
                "event_ts": f"{day}T12:00:00+00:00",
                "as_of_ts": as_of_ts,
            }
            out.setdefault(str(rule["id"]), rule)
    return list(out.values()), f"Federal Register API: {'; '.join(errors)}" if errors else None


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

    # Most feeds are American, so a plain newest-first cut would hide the rest of the world.
    # Keep recent stories from elsewhere and recent policy first, then fill up with the newest of everything.
    recent = (datetime.fromisoformat(as_of_ts) - timedelta(days=45)).isoformat()
    abroad = [x for x in unique if x["countryIso"] not in ("USA", "") and str(x["event_ts"]) >= recent][:45]
    policy = [x for x in unique if x["powerDriver"] == "STRATEGIC_POLICY"][:8]
    chosen: dict[str, dict[str, object]] = {}
    placeless = 0
    for item in [*abroad, *policy, *unique]:
        if len(chosen) == 85:
            break
        if not item["countryIso"]:
            placeless += 1
            if placeless > MAX_PLACELESS:  # they cannot be drawn on the map
                continue
        chosen.setdefault(str(item["id"]), item)
    combined = sorted(chosen.values(), key=lambda x: str(x["event_ts"]), reverse=True)

    payload = {
        "as_of_ts": as_of_ts,
        "count": len(combined),
        "warnings": warnings,
        "events": combined,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
