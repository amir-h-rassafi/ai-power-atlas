"""Fetchers for the AI stack observatory.

Each source is fetched independently. A good response is reduced to the rows we need and
saved in data/stack/cache/<id>.json (committed). If a later fetch fails, the last good copy
is served and marked "cached", so one dead upstream never blanks the site.
"""

from __future__ import annotations

import csv
import io
import json
import time
import re
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from config import USER_AGENT
from forecasts import estimated, fingerprint
from net import get

csv.field_size_limit(10**9)

OWID = "https://ourworldindata.org/grapher/{}.csv?useColumnShortNames=true"
CAIDA = "https://publicdata.caida.org/datasets/peeringdb"
NETWORK_SINCE = 2018
BLS_SERIES = {"storage": "PCU334112334112", "transformers": "PCU335311335311"}

SOURCES: dict[str, dict[str, str]] = {
    "epoch_dc": {"name": "Epoch AI, Frontier Data Centers", "url": "https://epoch.ai/data/data-centers", "license": "CC BY 4.0"},
    "epoch_chips": {"name": "Epoch AI, AI Chip Sales", "url": "https://epoch.ai/data/ai-chip-sales", "license": "CC BY 4.0"},
    "epoch_hardware": {"name": "Epoch AI, Machine Learning Hardware", "url": "https://epoch.ai/data/machine-learning-hardware", "license": "CC BY 4.0"},
    "epoch_models": {"name": "Epoch AI, AI Models", "url": "https://epoch.ai/data/ai-models", "license": "CC BY 4.0"},
    "epoch_bench": {"name": "Epoch AI, Benchmarking Hub (incl. METR, ARC Prize)", "url": "https://epoch.ai/benchmarks", "license": "CC BY 4.0"},
    "epoch_companies": {"name": "Epoch AI, AI Companies", "url": "https://epoch.ai/data/ai-companies", "license": "CC BY 4.0"},
    "epoch_owners": {"name": "Epoch AI, AI Chip Owners", "url": "https://epoch.ai/data/ai-chip-owners", "license": "CC BY 4.0"},
    "epoch_users": {"name": "Epoch AI, AI Chip Users", "url": "https://epoch.ai/data/ai-chip-users", "license": "CC BY 4.0"},
    "epoch_components": {"name": "Epoch AI, AI Chip Components", "url": "https://epoch.ai/data/ai-chip-components", "license": "CC BY 4.0"},
    "epoch_clusters": {"name": "Epoch AI, GPU Clusters", "url": "https://epoch.ai/data/gpu-clusters", "license": "CC BY 4.0"},
    "epoch_imports": {"name": "Epoch AI, AI Chip Imports", "url": "https://epoch.ai/data/ai-chip-imports", "license": "CC BY 4.0"},
    "aei": {"name": "Anthropic Economic Index", "url": "https://huggingface.co/datasets/Anthropic/EconomicIndex", "license": "CC BY"},
    "yc": {"name": "Y Combinator directory, via yc-oss", "url": "https://github.com/yc-oss/api", "license": "see source"},
    "npm": {"name": "npm download counts", "url": "https://github.com/npm/registry/blob/main/docs/download-counts.md", "license": "npm open data"},
    "pypi": {"name": "PyPI Stats download counts", "url": "https://pypistats.org/", "license": "PyPI public data"},
    "hf_open": {"name": "Hugging Face Hub, model downloads", "url": "https://huggingface.co/models?sort=downloads", "license": "Hugging Face public API"},
    "hf_robots": {"name": "Hugging Face Hub, LeRobot models", "url": "https://huggingface.co/models?library=lerobot", "license": "Hugging Face public API"},
    "owid_invest": {"name": "Our World in Data (Quid, AI Index)", "url": "https://ourworldindata.org/grapher/private-investment-in-artificial-intelligence", "license": "CC BY 4.0"},
    "owid_energy": {"name": "Our World in Data (Ember, IRENA, Energy Institute)", "url": "https://ourworldindata.org/energy", "license": "CC BY 4.0"},
    "owid_storage": {"name": "Our World in Data (McCallum)", "url": "https://ourworldindata.org/grapher/historical-cost-of-computer-memory-and-storage", "license": "CC BY 4.0"},
    "bls_ppi": {"name": "US Bureau of Labor Statistics, Producer Price Index", "url": "https://www.bls.gov/ppi/", "license": "US public domain"},
    "peeringdb": {"name": "PeeringDB, archived by CAIDA", "url": "https://publicdata.caida.org/datasets/peeringdb/", "license": "CAIDA public data / PeeringDB AUP"},
}


# For the "How it works" page: what each source gives, how it arrives, and the pages that use it.
DAILY = "Every day"
ABOUT: dict[str, tuple[str, str, str, list[str]]] = {
    "epoch_dc": ("Power, size and build dates of the largest AI campuses", "ZIP of CSV files", DAILY, ["overview", "powers", "blockers", "chips", "layers", "gigawatt"]),
    "epoch_chips": ("AI chips sold by each designer, with their specifications", "ZIP of CSV files", DAILY, ["overview", "blockers", "chips", "layers", "gigawatt"]),
    "epoch_hardware": ("Speed, power and links of every AI chip", "CSV file", DAILY, ["blockers", "layers"]),
    "epoch_models": ("Size of known training runs", "CSV file", DAILY, ["layers", "gigawatt"]),
    "epoch_bench": ("Model scores, task length and cost per task", "ZIP of CSV files", DAILY, ["overview", "powers", "blockers", "chips", "use", "layers"]),
    "epoch_companies": ("Revenue reported by AI labs", "ZIP of CSV files", DAILY, ["build", "layers"]),
    "epoch_owners": ("Who owns the chips, by quarter", "ZIP of CSV files", DAILY, ["chips"]),
    "epoch_users": ("Compute each lab can use", "ZIP of CSV files", DAILY, ["chips"]),
    "epoch_components": ("Share of memory, packaging and wafers taken by AI", "ZIP of CSV files", DAILY, ["blockers", "chips"]),
    "epoch_clusters": ("Known AI computers outside the US and China", "CSV file", DAILY, ["overview", "powers"]),
    "epoch_imports": ("AI chips received by each country", "ZIP of CSV files", DAILY, ["overview", "powers", "chips"]),
    "aei": ("What people and software use Claude for", "Open dataset", DAILY, ["use"]),
    "yc": ("Fields that new startups choose", "JSON files", DAILY, ["build"]),
    "npm": ("Downloads of JavaScript AI tools", "Public API", DAILY, ["build"]),
    "pypi": ("Downloads of Python AI tools", "Public API", DAILY, ["build"]),
    "hf_open": ("Downloads of open AI models by lab", "Public API", DAILY, ["build"]),
    "hf_robots": ("Robot-learning models published each month", "Public API", DAILY, ["robots"]),
    "owid_invest": ("Private investment in AI", "CSV file", DAILY, ["powers"]),
    "owid_energy": ("Electricity, solar, wind and nuclear by country and year", "CSV files", DAILY, ["overview", "powers", "blockers", "chips", "layers", "gigawatt"]),
    "owid_storage": ("Long-run price of memory and storage", "CSV file", DAILY, ["layers"]),
    "bls_ppi": ("US factory prices for storage and transformers", "Public API", DAILY, ["overview", "blockers", "layers"]),
    "peeringdb": ("Capacity of the internet's meeting points", "Daily archive", DAILY, ["overview", "blockers", "layers"]),
    "microsoft": ("Share of people using AI in 147 economies", "CSV file", "Every Sunday", ["powers", "use", "build", "layers", "news"]),
}


def num(value: object) -> float | None:
    try:
        return float(str(value).strip())
    except ValueError:
        return None


def get_paced(url: str) -> bytes:
    """For services that refuse bursts: one request a second, and one more try after a pause when told to slow down."""
    time.sleep(1)
    try:
        return get(url)
    except urllib.error.HTTPError as err:
        if err.code != 429:
            raise
        time.sleep(20)
        return get(url)


def rows(raw: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def pick(table: list[dict[str, str]], **columns: str) -> list[dict[str, str]]:
    """Keep only named columns; a renamed upstream column raises instead of yielding blanks."""
    missing = [c for c in columns.values() if table and c not in table[0]]
    if not table or missing:
        raise ValueError(f"unexpected schema; missing {missing or 'all rows'}")
    return [{k: (r[c] or "").strip() for k, c in columns.items()} for r in table]


def _zip(url: str) -> zipfile.ZipFile:
    return zipfile.ZipFile(io.BytesIO(get(url)))


def fetch_epoch_dc(_: object) -> object:
    z = _zip("https://epoch.ai/data/data_centers/data_centers.zip")
    timeline = pick(rows(z.read("data_center_timelines.csv")), dc="Data center", date="Date", mw="Power (MW)",
                    it="IT power (MW)", h100e="H100 equivalents", build="Construction cost (2025 USD billions)", mark="Construction status")
    return {
        "timeline": [{**r, "mark": fingerprint(r["mark"]), "est": estimated(r["mark"])} for r in timeline],
        "sites": pick(rows(z.read("data_centers.csv")), name="Name", country="Country", owner="Owner"),
    }


def fetch_epoch_chips(_: object) -> object:
    z = _zip("https://epoch.ai/data/ai_chip_sales.zip")
    return {
        "cumulative": pick(rows(z.read("cumulative_timelines.csv")), end="End date", maker="Chip manufacturer",
                           chip="Chip type (linked)", units="Number of units (median)", h100e="H100e compute power (median)",
                           incomplete="Incomplete"),
        "chips": pick(rows(z.read("chip_types.csv")), name="Name", maker="Designer", memory="Memory",
                      bandwidth="Memory bandwidth", tdp="TDP (W) (from ML Hardware (linked))",
                      tdp2="Unofficial estimated TDP (W)", h100e="H100e", fp16="16-bit FLOP/s", cost="Cost per chip (approx.)", released="Release date"),
    }


def fetch_epoch_hardware(_: object) -> object:
    return pick(rows(get("https://epoch.ai/data/ml_hardware.csv")), name="Hardware name", date="Release date",
                fp16="Tensor-FP16/BF16 performance (FLOP/s)", memory="Memory (bytes)", bandwidth="Memory bandwidth (byte/s)",
                link="Intranode bandwidth (byte/s)", tdp="TDP (W)")


def fetch_epoch_models(_: object) -> object:
    table = pick(rows(get("https://epoch.ai/data/all_ai_models.csv")), name="Model", date="Publication date",
                 org="Organization", flop="Training compute (FLOP)", confidence="Confidence")
    return [r for r in table if (num(r["flop"]) or 0) > 1e21 and r["date"] >= "2017"]


def fetch_epoch_bench(_: object) -> object:
    z = _zip("https://epoch.ai/data/benchmark_data.zip")
    return {
        "eci": pick(rows(z.read("epoch_capabilities_index/eci_scores.csv")), name="Display name", date="date", eci="eci",
                    org="Organization", country="Country (of organization)"),
        "metr": pick(rows(z.read("metr_time_horizons_external.csv")), name="Model version", date="Release date",
                     minutes="Time horizon", low="CI_low", high="CI_high"),
        "arc": pick(rows(z.read("arc_agi_external.csv")), name="Name", date="Release date", score="Score", cost="Cost per task"),
    }


def fetch_epoch_companies(_: object) -> object:
    z = _zip("https://epoch.ai/data/ai_companies.zip")
    return pick(rows(z.read("ai_companies_revenue_reports.csv")), company="Company", date="Date",
                revenue="Annualized revenue (USD)", scope="Scope")


def fetch_owid_energy(_: object) -> object:
    out: dict[str, object] = {}
    for key, slug, column in (
        ("generation", "electricity-generation", "total_generation__twh"),
        ("solar", "installed-solar-pv-capacity", "solar__total_gw"),
        ("wind", "cumulative-installed-wind-energy-capacity-gigawatts", "wind__total_gw"),
        ("nuclear", "nuclear-energy-generation", "nuclear_generation__twh"),
    ):
        table = pick(rows(get(OWID.format(slug))), entity="entity", code="code", year="year", value=column)
        out[key] = [r for r in table if r["code"] == "OWID_WRL" and r["year"] >= "2010"]
        if key == "generation":  # every recent year by country: countries report at different speeds
            out["by_country"] = [r for r in table if r["year"] >= "2020" and re.fullmatch(r"[A-Z]{3}", r["code"]) and num(r["value"]) is not None]
    return out


def fetch_epoch_clusters(_: object) -> object:
    """Known AI computer clusters outside the US and China, which the campus tracker mostly leaves out."""
    table = pick(rows(get("https://epoch.ai/data/gpu_clusters.csv")), name="Name", status="Status", certainty="Certainty", h100e="H100 equivalents",
                 country="Country", owner="Owner", date="First Operational Date", newer="Superseded by", twin="Possible Duplicate",
                 skip="Exclude", lat="latitude", lon="longitude")
    keep = [r for r in table if r["status"] == "Existing" and (num(r["h100e"]) or 0) >= 100 and not r["newer"] and not r["skip"] and r["twin"] != "True"
            and r["country"] not in ("", "United States of America", "China")]
    if len(keep) < 40:
        raise ValueError(f"only {len(keep)} clusters")
    return [{k: r[k] for k in ("name", "certainty", "h100e", "country", "owner", "date", "lat", "lon")} for r in keep]


HF = "https://huggingface.co/api/models"
OPEN_LABS = {"Alibaba Qwen": "Qwen", "Meta Llama": "meta-llama", "Google Gemma": "google", "OpenAI": "openai", "DeepSeek": "deepseek-ai",
             "Mistral": "mistralai", "Microsoft": "microsoft", "NVIDIA": "nvidia", "Moonshot Kimi": "moonshotai", "Z.ai GLM": "zai-org", "xAI": "xai-org"}


def fetch_hf_open(_: object) -> object:
    """Downloads over the last 30 days of each lab's 100 most downloaded text-generating models."""
    out = []
    for name, author in OPEN_LABS.items():
        found = []
        for task in ("text-generation", "image-text-to-text"):
            found += json.loads(get(f"{HF}?author={author}&pipeline_tag={task}&sort=downloads&direction=-1&limit=100"))
        out.append({"lab": name, "models": len(found), "downloads": sum(m.get("downloads") or 0 for m in found)})
    if sum(r["downloads"] for r in out) <= 0:
        raise ValueError("no downloads reported")
    return {"date": date.today().isoformat(), "labs": out}


def fetch_hf_robots(saved: object) -> object:
    """Robot-learning models published each month with LeRobot. Only months still changing are counted again."""
    months: dict[str, int] = dict(saved) if isinstance(saved, dict) else {}
    since = sorted(months)[-2] if len(months) > 2 else "0000"
    fresh: dict[str, int] = {}
    url: str | None = f"{HF}?filter=lerobot&sort=createdAt&direction=-1&limit=1000&expand[]=createdAt"
    while url:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=90) as resp:
            page = json.loads(resp.read())
            link = re.search(r'<([^>]+)>;\s*rel="next"', resp.headers.get("Link") or "")
        stamps = [m["createdAt"][:7] for m in page]
        for m in stamps:
            if m >= since:
                fresh[m] = fresh.get(m, 0) + 1
        url = link[1] if link and stamps and stamps[-1] >= since else None
    if not fresh:
        raise ValueError("no LeRobot models found")
    return dict(sorted({**{m: n for m, n in months.items() if m < since}, **fresh}.items()))


def fetch_owid_storage(_: object) -> object:
    table = pick(rows(get(OWID.format("historical-cost-of-computer-memory-and-storage"))), year="year", dram="memory",
                 disk="ddrives", ssd="ssd")
    return [r for r in table if r["year"] >= "2010"]


def fetch_bls_ppi(_: object) -> object:
    end = date.today().year
    body = json.dumps({"seriesid": list(BLS_SERIES.values()), "startyear": str(end - 8), "endyear": str(end)}).encode()
    reply = json.loads(get("https://api.bls.gov/publicAPI/v2/timeseries/data/", body))
    if reply.get("status") != "REQUEST_SUCCEEDED":
        raise ValueError(f"BLS: {reply.get('message')}")
    by_id = {s["seriesID"]: s["data"] for s in reply["Results"]["series"]}
    out = {}
    for key, sid in BLS_SERIES.items():
        pts = [[f"{r['year']}-{r['period'][1:]}-01", float(r["value"])] for r in by_id[sid]
               if r["period"] != "M13" and num(r["value"]) is not None]
        if not pts:
            raise ValueError(f"BLS: no data for {sid}")
        out[key] = sorted(pts)
    return out


def exchange_capacity_tbps(dump: bytes) -> float:
    """Sum of port speeds that networks list at internet exchanges, in Tbps."""
    ports = json.loads(dump)["netixlan"]["data"]
    return round(sum(p.get("speed") or 0 for p in ports) / 1e6, 1)


def fetch_peeringdb(previous: object) -> object:
    """One dump per December plus one per recent month. Dumps are ~100 MB, so known points are never re-fetched."""
    have = dict(previous or [])
    today = date.today()
    wanted = [(y, 12) for y in range(NETWORK_SINCE, today.year)] + [(today.year, today.month)]
    for year, month in wanted:
        stamp = f"{year}-{month:02d}-01"
        if stamp in have:
            continue
        listing = get(f"{CAIDA}/{year}/{month:02d}/").decode("latin-1")
        names = sorted(set(re.findall(r'href="(peeringdb_2_dump_[\d_]+\.json)"', listing)))
        if names:
            have[stamp] = exchange_capacity_tbps(get(f"{CAIDA}/{year}/{month:02d}/{names[0]}", timeout=600))
    if not have:
        raise ValueError("no PeeringDB dumps found")
    return sorted([k, v] for k, v in have.items())


def fetch_epoch_owners(_: object) -> object:
    return pick(rows(_zip("https://epoch.ai/data/ai_chip_owners.zip").read("cumulative_by_designer.csv")), maker="Chip manufacturer",
                owner="Owner", end="End date", h100e="Compute estimate in H100e (median)", notes="Notes")


def fetch_epoch_users(_: object) -> object:
    return pick(rows(_zip("https://epoch.ai/data/ai_chip_users.zip").read("year_end_by_lab.csv")), lab="Lab", date="Date",
                low="h100e_p5", mid="h100e_med", high="h100e_p95")


def fetch_epoch_components(_: object) -> object:
    return pick(rows(_zip("https://epoch.ai/data/ai_chip_components.zip").read("quarterly_by_designer.csv")), designer="Designer", end="End date",
                logic="Logic share (%) (median)", packaging="CoWoS share (%) (median)", hbm="HBM share (%) (median)")


def fetch_epoch_imports(_: object) -> object:
    table = pick(rows(_zip("https://epoch.ai/data/ai_chip_trade/ai_chip_trade.zip").read("by_country.csv")), quarter="Quarter", country="Country",
                 h100e="Cumulative compute capacity (H100e)", low="Cumulative compute capacity (H100e) (low)",
                 high="Cumulative compute capacity (H100e) (high)")
    latest = max(r["quarter"] for r in table)
    return [r for r in table if r["quarter"] == latest and (num(r["h100e"]) or 0) > 0]


def fetch_aei(previous: object) -> object:
    """Topics of Claude use. The files run to 200 MB, so a release already held is not downloaded again."""
    base = "https://huggingface.co/{}datasets/Anthropic/EconomicIndex"
    tree = json.loads(get(base.format("api/") + "/tree/main?recursive=true"))
    files = sorted(f["path"] for f in tree if re.fullmatch(r"release_\d{4}_\d\d_\d\d/data/aei_(claude_ai|1p_api)_[\d-]+\.csv", f["path"]))
    release = max(f.split("/")[0] for f in files)
    if previous and previous["release"] == release:
        return previous
    out: dict[str, object] = {"release": release}
    for key, part in (("chat", "aei_claude_ai"), ("api", "aei_1p_api")):
        path = next(f for f in files if f.startswith(release) and part in f)
        request = urllib.request.Request(base.format("") + f"/resolve/main/{path}", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=300) as resp:
            table = csv.DictReader(io.TextIOWrapper(resp, encoding="utf-8-sig"))
            keep = [r for r in table if r["geo_id"] == "GLOBAL" and r["metric_id"] == "pct" and r["category_name"] == "request" and r["hierarchy_level"] == "2"]
        month = max(r["date_start"] for r in keep)
        out[key] = {"month": month, "topics": {r["node_name"]: float(r["value"]) for r in keep if r["date_start"] == month}}
    return out


def fetch_yc(_: object) -> object:
    """Companies per batch year and field. Only counts are kept."""
    counts: dict[str, dict[str, int]] = {}
    for c in json.loads(get("https://yc-oss.github.io/api/companies/all.json")):
        year = (c.get("batch") or "").split(" ")[-1]
        if year.isdigit() and int(year) >= 2020:
            field = (c.get("subindustry") or c.get("industry") or "Other").split("->")[-1].strip()
            bucket = counts.setdefault(year, {})
            bucket[field] = bucket.get(field, 0) + 1
    if not counts:
        raise ValueError("YC: no batches")
    return counts


# Tool: (JavaScript packages on npm, Python packages on PyPI). Old and new package names of one tool are added up.
MODEL_SDKS: dict[str, tuple[list[str], list[str]]] = {
    "OpenAI": (["openai"], ["openai"]), "Anthropic": (["@anthropic-ai/sdk"], ["anthropic"]),
    "Google": (["@google/genai", "@google/generative-ai"], ["google-genai", "google-generativeai"]),
    "Mistral": (["@mistralai/mistralai"], ["mistralai"]), "Groq": (["groq-sdk"], ["groq"]),
    "Cohere": (["cohere-ai"], ["cohere"]), "Ollama": (["ollama"], ["ollama"])}
FRAMEWORKS: dict[str, tuple[list[str], list[str]]] = {
    "Model Context Protocol": (["@modelcontextprotocol/sdk"], ["mcp"]), "Vercel AI SDK": (["ai"], []),
    "LangChain": (["langchain"], ["langchain"]), "LangGraph": (["@langchain/langgraph"], ["langgraph"]),
    "Claude Agent SDK": (["@anthropic-ai/claude-agent-sdk"], ["claude-agent-sdk"]), "OpenAI Agents SDK": (["@openai/agents"], ["openai-agents"]),
    "LiteLLM": ([], ["litellm"]), "Transformers": ([], ["transformers"]), "Mastra": (["@mastra/core"], []),
    "Pydantic AI": ([], ["pydantic-ai"]), "CrewAI": ([], ["crewai"]), "LlamaIndex": (["llamaindex"], ["llama-index"])}
TOOLS = {**MODEL_SDKS, **FRAMEWORKS}


def blocks(days: dict[str, int], end: date, count: int) -> list[list]:
    """Downloads in 28-day blocks ending on `end`, newest last. A block with missing days raises, so a gap never looks like a fall."""
    out = []
    for back in range(count - 1, -1, -1):
        last = end - timedelta(days=28 * back)
        got = [days[d] for d in ((last - timedelta(days=i)).isoformat() for i in range(28)) if d in days]
        if len(got) < 27:
            raise ValueError(f"downloads: {28 - len(got)} days missing before {last}")
        out.append([last.isoformat(), sum(got)])
    return out


def fetch_npm(_: object) -> object:
    end = date.today() - timedelta(days=2)
    start = end - timedelta(days=28 * 6 - 1)
    out = {}
    for package in (p for js, _py in TOOLS.values() for p in js):
        found = json.loads(get_paced(f"https://api.npmjs.org/downloads/range/{start}:{end}/{package}"))["downloads"]
        out[package] = blocks({d["day"]: d["downloads"] for d in found}, end, 6)
    return out


def fetch_pypi(_: object) -> object:
    """PyPI installs without mirrors. The service keeps 180 days, so both registries use six 28-day blocks."""
    end = date.today() - timedelta(days=2)
    out = {}
    for package in (p for _js, py in TOOLS.values() for p in py):
        found = json.loads(get_paced(f"https://pypistats.org/api/packages/{package}/overall?mirrors=false"))["data"]
        out[package] = blocks({d["date"]: d["downloads"] for d in found}, end, 6)
    return out


def fetch_owid_invest(_: object) -> object:
    return pick(rows(get(OWID.format("private-investment-in-artificial-intelligence"))), entity="entity", year="year", usd="private_investment")


FETCHERS: dict[str, Callable[[object], object]] = {
    "epoch_dc": fetch_epoch_dc, "epoch_chips": fetch_epoch_chips, "epoch_hardware": fetch_epoch_hardware,
    "epoch_models": fetch_epoch_models, "epoch_bench": fetch_epoch_bench, "epoch_companies": fetch_epoch_companies,
    "epoch_owners": fetch_epoch_owners, "epoch_users": fetch_epoch_users, "epoch_components": fetch_epoch_components,
    "epoch_imports": fetch_epoch_imports, "epoch_clusters": fetch_epoch_clusters, "hf_open": fetch_hf_open, "hf_robots": fetch_hf_robots, "aei": fetch_aei, "yc": fetch_yc, "npm": fetch_npm, "pypi": fetch_pypi, "owid_invest": fetch_owid_invest,
    "owid_energy": fetch_owid_energy, "owid_storage": fetch_owid_storage, "bls_ppi": fetch_bls_ppi, "peeringdb": fetch_peeringdb,
}


def sizes(data: object, path: str = "") -> dict[str, int]:
    """Number of rows in every table of a source."""
    if isinstance(data, list):
        return {path: len(data)}
    if isinstance(data, dict):
        out = {path: len(data)}
        for k, v in data.items():
            if isinstance(v, (list, dict)):
                out.update(sizes(v, f"{path}/{k}"))
        return out
    return {}


def shrunk(new: object, old: object, keep: float = 0.8) -> str | None:
    """Why a fresh response looks cut short next to the last good copy, or None. Small tables may vary."""
    after = sizes(new)
    return next((f"{p or 'table'} fell from {n} to {after.get(p, 0)} rows" for p, n in sizes(old).items() if n >= 20 and after.get(p, 0) < keep * n), None)


def load_all(cache_dir: Path, offline: bool = False, force: bool = False) -> tuple[dict[str, object], dict[str, dict[str, object]]]:
    """Return (data, status) for every source, falling back to the last good copy on failure."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    def one(sid: str) -> tuple[object, dict[str, object]]:
        path = cache_dir / f"{sid}.json"
        saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        error = None
        if not offline:
            try:
                fresh = FETCHERS[sid](saved["data"] if saved else None)
                if saved and not force and (why := shrunk(fresh, saved["data"])):
                    raise ValueError(why)
                saved = {"fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "data": fresh}
                path.write_text(json.dumps(saved, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
            except Exception as exc:  # any upstream fault: keep the last good copy and report it
                error = f"{type(exc).__name__}: {exc}"[:200]
                print(f"   ! {sid}: {error}")
        if saved is None:
            raise RuntimeError(f"{sid} failed and has no cached copy: {error}")
        return saved["data"], {**SOURCES[sid], "fetchedAt": saved["fetchedAt"], "status": "cached" if error or offline else "live", "error": error}

    with ThreadPoolExecutor(6) as pool:
        results = dict(zip(FETCHERS, pool.map(one, FETCHERS)))
    return {k: v[0] for k, v in results.items()}, {k: v[1] for k, v in results.items()}
