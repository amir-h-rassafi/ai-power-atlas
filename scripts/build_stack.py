#!/usr/bin/env python3
"""Derive the AI stack observatory bundle (public/data/stack.json) from open data.

Usage: python3 scripts/build_stack.py [--offline] [--force]
  --offline  rebuild from data/stack/cache without touching the network
  --force    accept a large move or a much smaller table, after a person has checked it
"""

from __future__ import annotations

import argparse
import json
import math
import os
import statistics
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import periods
from config import COUNTRY_NAME_TO_ISO3
from market import LABS, latest_power, market, problems as market_problems, quarter, releases, robots, shared, story
from scrape_epoch import certainty
from forecasts import load as load_forecasts, remember, save as save_forecasts, settle
from stack_sources import ABOUT, load_all, num

ROOT = Path(__file__).resolve().parent.parent
BASE = "2024-03-31"  # first quarter in which Epoch's chip estimates cover every tracked designer
Points = list[list]


# ---------- small maths ----------

def years(a: str, b: str) -> float:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days / 365.25


def value_at(points: Points, when: str) -> float | None:
    """Log-interpolated value; None outside the observed range."""
    if not points or when < points[0][0] or when > points[-1][0]:
        return None
    for (d0, v0), (d1, v1) in zip(points, points[1:]):
        if d0 <= when <= d1:
            if d0 == d1:
                return v1
            t = years(d0, when) / years(d0, d1)
            return math.exp(math.log(v0) + t * (math.log(v1) - math.log(v0)))
    return points[-1][1]


def annual_multiple(points: Points, since: str = BASE) -> float:
    """Average growth per year, as a multiple, from `since` to the last observation."""
    start = value_at(points, since)
    if start is None:
        raise ValueError(f"series does not cover {since}")
    return (points[-1][1] / start) ** (1 / years(since, points[-1][0]))


def doubling_months(multiple: float) -> float | None:
    return round(12 * math.log(2) / math.log(multiple), 1) if multiple > 1.001 else None


def record(points: Points, better=max) -> Points:
    """Keep only the observations that set a new best."""
    out: Points = []
    for d, v in sorted(points):
        if not out or better(v, out[-1][1]) != out[-1][1]:
            if out and out[-1][0] == d:
                out.pop()
            out.append([d, v])
    return out


def sig(v: float, n: int = 5) -> float:
    return float(f"{v:.{n}g}")


def tidy(points: Points) -> Points:
    return [[d, sig(v)] for d, v in points]


def power_of_ten(v: float) -> str:
    mantissa, exponent = f"{v:.1e}".split("e")
    return f"{mantissa}×10{str(int(exponent)).translate(str.maketrans('0123456789-', '⁰¹²³⁴⁵⁶⁷⁸⁹⁻'))}"


def pace(multiple: float) -> str | None:
    """Doubling every year or faster is racing ahead; under 30% a year is falling behind."""
    return "ahead" if multiple >= 2 else "behind" if multiple < 1.3 else None


def clean_owner(raw: str) -> str:
    return raw.split(",")[0].split("#")[0].strip()


# ---------- derived series ----------

def campus_power(timeline: list[dict], today: str, ran: list[dict] | None = None) -> tuple[Points, Points, dict[str, float]]:
    """Total power of tracked campuses: operating to date, announced after, and current MW by site.

    `ran` holds the steps that count as running (see forecasts.py); without it, every step dated up to today does.
    """
    def group(table: list[dict]) -> dict[str, list[tuple[str, float]]]:
        out: dict[str, list[tuple[str, float]]] = defaultdict(list)
        for r in sorted(table, key=lambda r: r["date"]):
            mw = num(r["mw"])
            if mw is not None and r["date"]:
                out[r["dc"]].append((r["date"], mw))
        return out

    by_site, running = group(timeline), group(timeline if ran is None else ran)

    def at(when: str) -> dict[str, float]:
        book = running if when <= today else by_site
        return {s: next((mw for d, mw in reversed(book.get(s, [])) if d <= when), 0.0) for s in by_site}

    first = date(2023, 1, 1)
    last = max(d for steps in by_site.values() for d, _ in steps)
    months = []
    while first.isoformat() <= last:
        months.append(first.isoformat())
        first = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    now = at(today)
    total_now = sum(now.values()) / 1000
    actual = [[m, sum(at(m).values()) / 1000] for m in months if m <= today]
    actual = [p for p in actual if p[1] > 0] + ([[today, total_now]] if months and today not in months else [])
    planned = [[today, total_now]] + [[m, sum(at(m).values()) / 1000] for m in months if m > today]
    return actual, planned, now


def estimated_share(ran: list[dict], by_site: dict[str, float]) -> float | None:
    """Percent of running power whose latest status Epoch words as its own estimate. None for data saved before this was kept."""
    said: dict[str, bool] = {}
    for r in sorted(ran, key=lambda r: r["date"]):
        if r.get("est") is not None:
            said[r["dc"]] = r["est"]
    total = sum(by_site.values())
    return sum(mw for dc, mw in by_site.items() if said.get(dc)) / total * 100 if said and total else None


def campus_steps(timeline: list[dict]) -> dict[str, list[list]]:
    """Each campus's IT power at every dated point, for the map's time control. Includes announced dates."""
    out: dict[str, list[list]] = defaultdict(list)
    for r in sorted(timeline, key=lambda r: r["date"]):
        it = num(r["it"])
        if it is None or not r["date"]:
            continue
        steps = out[r["dc"]]
        if not steps or steps[-1][1] != round(it, 1):
            steps.append([r["date"], round(it, 1)])
    return dict(out)


# Places Epoch lists without coordinates.
PLACES = {"University of Bristol Isambard-AI": (51.503, -2.479), "NVIDIA Cambridge-1": (51.77, 0.09), "NAVER Corp Sejong": (36.48, 127.29),
          "NHN Cloud's National AI Data Center": (35.23, 126.87)}


def clusters(rows: list[dict], per_country: int = 3) -> list[dict]:
    """The largest known clusters in each country outside the US and China."""
    by: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        name = r["country"].replace(" (the)", "")
        iso = {"Hong Kong": "HKG"}.get(name) or COUNTRY_NAME_TO_ISO3.get(name.lower())
        spot = PLACES.get(r["name"]) or (num(r["lat"]), num(r["lon"]))
        if iso:
            by[iso].append({"name": r["name"].strip('"'), "iso3": iso, "country": name, "h100e": round(num(r["h100e"])), "owner": r["owner"].replace(",", ", "), "since": r["date"],
                            "likely": r["certainty"] != "Confirmed", "lat": spot[0], "lon": spot[1]})
    return [c for rows in by.values() for c in sorted(rows, key=lambda c: -c["h100e"])[:per_country]]


def fleet(chips: dict) -> dict[str, object]:
    """Installed compute and HBM by quarter, cut at the last quarter every designer has reported."""
    spec = {c["name"]: c for c in chips["chips"]}
    compute: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    hbm: dict[str, float] = defaultdict(float)
    unknown: set[str] = set()
    last_by_maker: dict[str, str] = {}
    for r in chips["cumulative"]:
        units, h100e = num(r["units"]), num(r["h100e"])
        if units is None or h100e is None:
            continue
        compute[r["end"]][r["maker"]] += h100e
        memory = num(spec.get(r["chip"], {}).get("memory", ""))
        if memory:
            hbm[r["end"]] += units * memory
        else:
            unknown.add(r["chip"])
        if not r["incomplete"]:
            last_by_maker[r["maker"]] = max(last_by_maker.get(r["maker"], ""), r["end"])
    end = min(last_by_maker.values())
    quarters = sorted(q for q in compute if q <= end)
    makers = sorted({m for q in quarters for m in compute[q]}, key=lambda m: -compute[end].get(m, 0))
    return {
        "end": end, "makers": makers, "unknown": sorted(unknown),
        "by_maker": {m: [[q, compute[q].get(m, 0.0)] for q in quarters] for m in makers},
        "total": [[q, sum(compute[q].values())] for q in quarters],
        "hbm": [[q, hbm[q] / 1e18] for q in quarters],
    }


def simulator(chips: dict, timeline: list[dict], frontier_flop: list, generation_twh: float) -> dict[str, object]:
    ratios, build = [], []
    for r in timeline:
        mw, it, cost = num(r["mw"]), num(r["it"]), num(r["build"])
        if mw and it:
            ratios.append(mw / it)
        if mw and cost:
            build.append(cost * 1e9 / (mw * 1e6))
    menu = []
    for c in chips["chips"]:
        watts = num(c["tdp"]) or num(c["tdp2"])
        vals = [num(c[k]) for k in ("fp16", "memory", "bandwidth", "cost", "h100e")]
        if watts and all(vals) and c["released"] >= "2022-09":
            fp16, memory, bandwidth, cost, h100e = vals
            menu.append({"name": c["name"], "maker": c["maker"], "watts": watts, "fp16": fp16, "memory": memory,
                         "bandwidth": bandwidth, "cost": cost, "h100e": round(h100e, 3), "released": c["released"]})
    menu.sort(key=lambda c: c["released"])
    return {"chips": menu, "facilityRatio": round(statistics.median(ratios), 3),
            "buildUsdPerWatt": round(statistics.median(build), 2), "frontier": frontier_flop, "worldTwh": generation_twh}


# ---------- assembly ----------

def chart(cid: str, title: str, unit: str, source: str, series: list[dict], **extra) -> dict:
    for s in series:
        if "points" in s:
            s["points"] = tidy(s["points"])
    return {"id": cid, "title": title, "unit": unit, "source": source, "series": series, **extra}


def pct(m: float) -> str:
    """Growth multiple as words: 2.31 -> '2.3× a year', 1.034 -> '3% a year'."""
    return f"{m:.1f}× a year" if m >= 2 else f"{(m - 1) * 100:.0f}% a year"


def build(data: dict, status: dict, curated: dict, adoption: list | None, today: str, countries_ai: list | None = None, ledger: dict | None = None) -> dict:
    energy, bls, bench = data["owid_energy"], data["bls_ppi"], data["epoch_bench"]
    yearly = lambda key: [[f"{r['year']}-12-31", num(r["value"])] for r in energy[key] if num(r["value"])]  # noqa: E731
    generation, solar, wind = yearly("generation"), yearly("solar"), yearly("wind")
    wind_at = dict(map(tuple, wind))
    renewables = [[d, v + wind_at[d]] for d, v in solar if d in wind_at]

    timeline = data["epoch_dc"]["timeline"]
    ran, late = settle(timeline, today, load_forecasts() if ledger is None else ledger)
    actual, planned, by_site = campus_power(timeline, today, ran)
    in_it = lambda table: [{**r, "mw": r["it"]} for r in table]  # noqa: E731
    it_by_site = campus_power(in_it(timeline), today, in_it(ran))[2]
    due = {r["dc"]: [r["date"], round(num(r["it"]) or 0, 1)] for r in sorted(late, key=lambda r: r["date"])}
    due = {k: v for k, v in due.items() if abs(v[1] - it_by_site.get(k, 0)) >= 1}
    due_gw = sum(v[1] - it_by_site.get(k, 0) for k, v in due.items()) / 1000
    sites = {s["name"]: s for s in data["epoch_dc"]["sites"]}
    by_country: dict[str, float] = defaultdict(float)
    by_owner: dict[str, float] = defaultdict(float)
    unnamed, doubtful = [], 0.0
    for name, mw in by_site.items():
        site = sites.get(name, {})
        by_country[site.get("country") or "Unknown"] += mw
        owner = clean_owner(site.get("owner", ""))
        if owner and owner != "Undisclosed":
            by_owner[LABS.get(owner, owner)] += mw
            doubtful += mw if certainty(site["owner"]) else 0
        elif mw > 0:
            unnamed.append(mw)  # unrelated sites, so never one bar in a ranking
    campus_total = sum(by_site.values())
    estimate = estimated_share(ran, by_site)
    last_year = annual_multiple(actual, f"{int(today[:4]) - 1}{today[4:]}".replace("02-29", "02-28"))
    # Same campuses, counting only what reaches the computers; this is the figure the globe shows.
    it_total = sum(it_by_site.values())

    flt = fleet(data["epoch_chips"])
    hw = [r for r in data["epoch_hardware"] if r["date"] and r["date"] <= today]
    spec = lambda key, scale: [[r["date"], num(r[key]) / scale] for r in hw if num(r[key])]  # noqa: E731
    efficiency = record([[r["date"], num(r["fp16"]) / num(r["tdp"]) / 1e12] for r in hw if num(r["fp16"]) and num(r["tdp"])])
    watts, links = record(spec("tdp", 1)), record(spec("link", 1e12))
    # Memory records come from chips Epoch estimates sales for: the wider hardware table includes
    # SRAM-only parts and unverified entries that would set false records.
    sold = [c for c in data["epoch_chips"]["chips"] if c["released"] and c["released"] <= today]
    memory = record([[c["released"], num(c["memory"]) / 1e9] for c in sold if num(c["memory"])])
    bandwidth = record([[c["released"], num(c["bandwidth"]) / 1e12] for c in sold if num(c["bandwidth"])])
    eff_2022 = [v for d, v in efficiency if d <= "2022-12-31"][-1]
    eff_gain = (efficiency[-1][1] / eff_2022 - 1) * 100

    storage, transformers = bls["storage"], bls["transformers"]
    storage_yoy = storage[-1][1] / (value_at(storage, f"{int(storage[-1][0][:4]) - 1}{storage[-1][0][4:]}") or storage[0][1])
    prices = data["owid_storage"]
    price = lambda key: [[f"{r['year']}-12-31", num(r[key])] for r in prices if num(r[key])]  # noqa: E731

    network = data["peeringdb"]

    models = [r for r in data["epoch_models"] if r["date"] <= today]
    training = record([[r["date"], num(r["flop"])] for r in models])
    top_model = max(models, key=lambda r: num(r["flop"]))
    eci = [r for r in bench["eci"] if num(r["eci"]) and r["date"] and r["date"] <= today]
    side = lambda c: record([[r["date"], num(r["eci"])] for r in eci if r["country"].startswith(c)])  # noqa: E731
    us, china = side("United States"), side("China")
    matched = next((d for d, v in us if v >= china[-1][1]), None)
    lag_months = round(years(matched, china[-1][0]) * 12, 1) if matched else None
    best = max(eci, key=lambda r: num(r["eci"]))
    champion: dict[str, dict] = {}
    for r in sorted(eci, key=lambda r: -num(r["eci"])):
        champion.setdefault(r["org"].split(",")[0], r)
    top20 = releases(eci, 20)
    horizon = record([[r["date"], num(r["minutes"])] for r in bench["metr"] if num(r["minutes"]) and r["date"]])

    top_metr = max((r for r in bench["metr"] if num(r["minutes"])), key=lambda r: num(r["minutes"]))

    arc = [(r["date"], num(r["score"]), num(r["cost"])) for r in bench["arc"] if r["date"]]
    task_cost = record([[d, c] for d, s, c in arc if s is not None and s >= 0.5 and c], better=min)
    revenue = {c: sorted([r["date"], num(r["revenue"]) / 1e9] for r in data["epoch_companies"]
                         if r["company"] == c and r["scope"] == "Full company" and num(r["revenue"]) and "2023" <= r["date"] <= today)
               for c in ("OpenAI", "Anthropic")}

    def growth(points: Points) -> dict:
        m = annual_multiple(points)
        return {"perYear": round(m, 3), "doublingMonths": doubling_months(m), "since": BASE, "to": points[-1][0], "text": pct(m)}

    # The comparison at the heart of the page: every layer indexed to 1 at BASE.
    lanes = [
        ("models", "AI task length", horizon, "epoch_bench"),
        ("compute", "AI compute", flt["total"], "epoch_chips"),
        ("memory", "AI memory (HBM)", flt["hbm"], "epoch_chips"),
        ("campuses", "AI campus power", actual, "epoch_dc"),
        ("network", "Internet exchanges", network, "peeringdb"),
        ("energy", "Solar and wind", renewables, "owid_energy"),
        ("grid", "Electricity output", generation, "owid_energy"),
    ]
    divergence = []
    for lid, name, points, source in lanes:
        base = value_at(points, BASE)
        if base is None:
            raise ValueError(f"{name} does not cover {BASE}")
        divergence.append({"id": lid, "name": name, "source": source, "growth": growth(points), "pace": pace(annual_multiple(points)),
                           "points": tidy([[BASE, 1.0]] + [[d, v / base] for d, v in points if d > BASE])})

    g = {d["id"]: d["growth"] for d in divergence}
    us_share = by_country["United States"] / campus_total * 100
    leader = flt["makers"][0]
    leader_share = flt["by_maker"][leader][-1][1] / flt["total"][-1][1] * 100
    countries = sorted(((r["entity"], num(r["value"]) or 0) for r in latest_power(energy["by_country"]).values()), key=lambda x: -x[1])
    world = generation[-1][1]
    added = renewables[-1][1] - renewables[-2][1]
    gen_growth = (generation[-1][1] / generation[-2][1] - 1) * 100
    end_plan = planned[-1]

    top = lambda d, n: [{"name": k, "value": sig(v)} for k, v in sorted(d.items(), key=lambda x: -x[1])[:n] if v > 0]  # noqa: E731
    main_makers = flt["makers"][:4]
    rest = [[q, sum(flt["by_maker"][m][i][1] for m in flt["makers"][4:])] for i, (q, _) in enumerate(flt["total"])]

    layers = [
        {"id": "models", "name": "Models", "value": horizon[-1][1] / 60, "unit": "hours", "label": "longest task finished half the time (METR)",
         "asOf": horizon[-1][0], "growth": g["models"],
         "headline": f"China's best model trails the US frontier by about {lag_months:.0f} months" if lag_months else "China's best model leads the US frontier",
         "body": f"{best['name']} ({best['org']}) holds the top score on Epoch's capability index. The largest known training run is {top_model['name']}, at {power_of_ten(num(top_model['flop']))} operations. METR's longest time horizon has a wide margin: {num(top_metr['low']) / 60:.0f} to {num(top_metr['high']) / 60:.0f} hours.",
         "charts": [
             chart("eci", "Best model so far, Epoch Capabilities Index", "", "epoch_bench",
                   [{"name": "United States", "points": us}, {"name": "China", "points": china}], step=True, fromZero=False),
             chart("bestlab", "Best model from each lab, same index", "", "epoch_bench", [],
                   bars=[{"name": f"{LABS.get(o, o)}: {r['name']}", "value": round(num(r["eci"]), 1)} for o, r in list(champion.items())[:12]]),
             chart("horizon", "Longest task at 50% success", "min", "epoch_bench", [{"name": "Record", "points": horizon}], step=True, log=True),
             chart("training", "Largest training run", "FLOP", "epoch_models", [{"name": "Record", "points": [p for p in training if p[0] >= "2019"]}], step=True, log=True)]},
        {"id": "economics", "name": "Demand", "value": sum(revenue[c][-1][1] for c in revenue), "unit": "$bn", "label": "combined annualised revenue, OpenAI and Anthropic",
         "asOf": min(revenue[c][-1][0] for c in revenue), "growth": None,
         "headline": f"The same reasoning task costs {task_cost[0][1] / task_cost[-1][1]:.0f}× less than in {date.fromisoformat(task_cost[0][0]):%B %Y}",
         "body": "Price here is the cheapest model scoring at least 50% on ARC-AGI-1. Revenue figures are company disclosures and media reports, not audited accounts.",
         "charts": [
             chart("revenue", "Annualised revenue", "$bn", "epoch_companies", [{"name": c, "points": revenue[c]} for c in revenue]),
             chart("taskcost", "Cheapest ARC-AGI-1 task at 50%+", "$", "epoch_bench", [{"name": "Lowest cost", "points": task_cost}], step=True)]
             + ([chart("adoption", "Median country, share of adults using AI", "%", "microsoft", [{"name": "Median", "points": adoption}])] if adoption else [])},
        {"id": "compute", "name": "Chips", "value": flt["total"][-1][1] / 1e6, "unit": "million", "label": "H100-equivalents sold to date",
         "asOf": flt["end"], "growth": g["compute"],
         "headline": f"{leader} designed {leader_share:.0f}% of the AI compute sold so far, among six designers with estimates",
         "body": f"The best 16-bit efficiency on record is {efficiency[-1][1]:.1f} trillion operations per watt, {eff_gain:.0f}% above late 2022, while the hottest chip draws {watts[-1][1]:,.0f} W."
                 + (" Growth has come from volume, power and lower-precision maths." if eff_gain < 30 else "") + " AMD, Amazon and Huawei are counted from 2024.",
         "charts": [
             chart("fleet", "AI compute sold, by designer (H100-equivalents)", "", "epoch_chips",
                   [{"name": m, "points": flt["by_maker"][m]} for m in main_makers] + [{"name": "Others", "points": rest}], stack=True),
             chart("efficiency", "Best 16-bit operations per watt", "TFLOP/s/W", "epoch_hardware", [{"name": "Record", "points": [p for p in efficiency if p[0] >= "2016"]}], step=True),
             chart("watts", "Highest chip power draw", "W", "epoch_hardware", [{"name": "Record", "points": [p for p in watts if p[0] >= "2016"]}], step=True)]},
        {"id": "memory", "name": "Memory", "value": flt["hbm"][-1][1], "unit": "EB", "label": "high-bandwidth memory on AI chips sold",
         "asOf": flt["end"], "growth": g["memory"],
         "headline": (f"Memory is falling behind compute: {g['memory']['text']} against {g['compute']['text']}"
                      if g["memory"]["perYear"] < g["compute"]["perYear"] * 0.9 else f"Memory is keeping pace with compute, at {g['memory']['text']}"),
         "body": f"The best-equipped chip in volume production carries {memory[-1][1]:,.0f} GB and reads it at {bandwidth[-1][1]:.1f} TB/s. Installed memory is units sold times memory per chip"
                 + (f"; {', '.join(flt['unknown'])} are left out because their memory size is not published." if flt["unknown"] else "."),
         "charts": [
             chart("hbm", "HBM on AI chips sold", "EB", "epoch_chips", [{"name": "HBM", "points": flt["hbm"]}], area=True),
             chart("perchip", "Most memory on one accelerator", "GB", "epoch_chips", [{"name": "Record", "points": [p for p in memory if p[0] >= "2016"]}], step=True),
             chart("bandwidth", "Fastest memory on one accelerator", "TB/s", "epoch_chips", [{"name": "Record", "points": [p for p in bandwidth if p[0] >= "2016"]}], step=True)]},
        {"id": "storage", "name": "Storage", "value": (storage_yoy - 1) * 100, "unit": "%", "label": "change in US storage-device producer prices over 12 months",
         "asOf": storage[-1][0], "growth": None, "signed": True,
         "headline": (f"US storage prices are up {(storage_yoy - 1) * 100:.0f}% in a year" if storage_yoy > 1 else f"US storage prices are down {(1 - storage_yoy) * 100:.0f}% in a year"),
         "body": "No open feed counts AI storage shipped, so price is the signal. The long-run $/TB series stops in 2023, before the current squeeze.",
         "charts": [
             chart("ppi", "Producer price index, storage devices", "index", "bls_ppi", [{"name": "Storage devices", "points": storage}], area=True),
             chart("disk", "Hard disk price", "$/TB", "owid_storage", [{"name": "Disk", "points": price("disk")}]),
             chart("ssd", "Solid-state price", "$/TB", "owid_storage", [{"name": "SSD", "points": price("ssd")}])]},
        {"id": "network", "name": "Network", "value": network[-1][1] / 1000, "unit": "Pbps", "label": "port capacity at internet exchanges",
         "asOf": network[-1][0], "growth": g["network"],
         "headline": f"The public internet's meeting points grow {g['network']['text']}, far behind compute" if g["network"]["perYear"] < g["compute"]["perYear"] * 0.8 else f"Exchange capacity grows {g['network']['text']}",
         "body": f"Inside the data centre, one accelerator's scale-up link now moves {links[-1][1]:.1f} TB/s. Exchange capacity is what networks list on PeeringDB; private peering is not counted.",
         "charts": [
             chart("ixp", "Internet exchange port capacity", "Tbps", "peeringdb", [{"name": "Capacity", "points": network}], area=True),
             chart("links", "Fastest chip-to-chip link", "TB/s", "epoch_hardware", [{"name": "Record", "points": [p for p in links if p[0] >= "2016"]}], step=True)]},
        {"id": "campuses", "name": "AI campuses", "value": campus_total / 1000, "unit": "GW", "label": f"facility power running across {sum(v > 0 for v in by_site.values())} tracked campuses" + (f", {estimate:.0f}% of it estimated" if estimate else ""),
         "asOf": today, "growth": g["campuses"],
         "headline": f"{us_share:.0f}% of tracked AI campus power is in the United States",
         "body": f"About {it_total / 1000:.1f} GW of that reaches the computers; the rest is mostly cooling and losses. " + (f"For {estimate:.0f}% of the power, Epoch describes what it expects to be running, not what it has seen. " if estimate else "") + (f"Another {due_gw:.1f} GW at {len(due)} campus{"" if len(due) == 1 else "es"} was due by now, but Epoch has not confirmed it, so it is not counted. " if due else "") + f"Announced schedules take the same campuses to {end_plan[1]:.0f} GW by {end_plan[0][:4]}. Epoch tracks the largest sites, not every data centre, and early growth partly reflects coverage.",
         "charts": [
             chart("campus", "Facility power of tracked AI campuses", "GW", "epoch_dc", [{"name": "Running", "points": actual}, {"name": "Announced", "points": planned, "projected": True}], area=True),
             chart("bycountry", "Running now, by country", "MW", "epoch_dc", [], bars=top(by_country, 5)),
             chart("byowner", "Running now, by named owner", "MW", "epoch_dc", [], bars=top(by_owner, 5),
                   note=" ".join([*([f"{len(unnamed)} campuses with {sum(unnamed) / 1000:.1f} GW have no named owner and are left out."] if unnamed else []),
                                  *([f"Epoch marks the owners of {doubtful / 1000:.1f} GW as likely or speculative."] if doubtful else [])]))]},
        {"id": "energy", "name": "Energy", "value": world, "unit": "TWh", "label": f"electricity generated worldwide in {generation[-1][0][:4]}",
         "asOf": generation[-1][0], "growth": g["grid"],
         "headline": f"The world made {gen_growth:.1f}% more electricity in {generation[-1][0][:4]}",
         "body": f"Solar and wind capacity grows much faster, {g['energy']['text']}, and added {added:,.0f} GW that year. Getting it to a campus is harder: US transformer prices are {transformers[-1][1] / value_at(transformers, '2020-01-01'):.1f}× their January 2020 level.",
         "charts": [
             chart("generation", "Electricity generated", "TWh", "owid_energy", [{"name": "World", "points": generation}]),
             chart("renewables", "Solar and wind capacity", "GW", "owid_energy", [{"name": "Solar", "points": solar}, {"name": "Wind", "points": wind}], stack=True),
             chart("transformers", "Producer price index, transformers", "index", "bls_ppi", [{"name": "Transformers", "points": transformers}])]},
    ]
    for layer in layers:
        layer["value"] = sig(layer["value"])
        layer["pace"] = pace(layer["growth"]["perYear"]) if layer["growth"] else None
    # Storage has no volume series; a steep price rise is the evidence that supply is short.
    next(x for x in layers if x["id"] == "storage")["pace"] = "behind" if storage_yoy > 1.2 else None

    orgs: dict[str, float] = defaultdict(float)
    for lab, part in shared(top20, "org"):
        orgs[lab] += part
    computed = lambda cid, layer, name, basis, as_of, shares, source: {  # noqa: E731
        "id": cid, "layer": layer, "name": name, "basis": basis, "asOf": as_of, "computed": True, "source": status[source]["name"],
        "url": status[source]["url"], "shares": [[k, round(v, 1)] for k, v in shares[:5]]}
    control = [
        *curated["control"],
        computed("gpu", "compute", "AI chips", "Compute sold to date by the six designers with public estimates, H100-equivalents", flt["end"],
                 [(m, flt["by_maker"][m][-1][1] / flt["total"][-1][1] * 100) for m in flt["makers"]], "epoch_chips"),
        computed("campus", "campuses", "AI campuses, by country", "Running facility power of tracked campuses", today,
                 [(k, v / campus_total * 100) for k, v in sorted(by_country.items(), key=lambda x: -x[1]) if v > 0], "epoch_dc"),
        computed("power", "energy", "Electricity, by country", f"Generation in {generation[-1][0][:4]}, or a country's latest year", generation[-1][0],
                 [(k, v / world * 100) for k, v in countries], "owid_energy"),
        computed("frontier", "models", "Frontier models", "Share of the 20 highest-scoring releases on Epoch's index, one per lab and day", best["date"],
                 [(k, v / len(top20) * 100) for k, v in sorted(orgs.items(), key=lambda x: -x[1])], "epoch_bench"),
    ]
    for c in control:
        c["reviewDue"] = bool(c.get("reviewBy") and c["reviewBy"] < today)
    control.sort(key=lambda c: -c["shares"][0][1])

    compute, grid = g["compute"], g["grid"]
    newest = data_to(data, today, adoption)
    mk = market(data, by_country, eci, curated, countries_ai or [], today, estimate)
    tight = {x["id"]: x["points"][-1][1] for x in mk["squeeze"]["series"]}
    answers = [
        {"q": "Who is ahead?", "href": "#powers", "pace": None,
         "a": f"The US, with {us_share:.0f}% of tracked AI campus power" + (f". China's best model is {lag_months:.0f} months behind" if lag_months else "")},
        {"q": "What is blocking growth?", "href": "#blockers", "pace": "behind",
         "a": f"Memory: four chip designers took {tight['hbm']:.0f}% of the fastest kind in {quarter(mk['squeeze']['asOf'])}. Electricity grows just {grid['text']}"},
        {"q": "Who has the leverage?", "href": "#chips", "pace": None,
         "a": f"{leader}, with {leader_share:.0f}% of tracked AI compute sold; ASML and TSMC beneath it"},
        {"q": "Where is there room to build?", "href": "#build", "pace": "ahead", "a": f"{mk['niche']['name']} tools: spending is up {mk['niche']['growth']}× and startups lead"},
    ]
    return {
        "schema": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "base": BASE,
        "headline": f"AI compute grows {compute['text']}. The electricity beneath it grows {grid['text']}.",
        "answers": answers,
        "market": mk,
        "story": story(mk, countries_ai or [], actual, planned, g["campuses"]["perYear"], last_year, world, task_cost, data["yc"], today),
        "electricity": {"year": generation[-1][0][:4],
                        "twh": {k: sig(num(r["value"]), 4) for k, r in latest_power(energy["by_country"]).items()},
                        "asOf": {k: r["year"] for k, r in latest_power(energy["by_country"]).items()},
                        "world": {r["year"]: num(r["value"]) for r in energy["generation"] if r["year"] >= "2020"},
                        "history": {y: {r["code"]: sig(num(r["value"]), 4) for r in energy["by_country"] if r["year"] == y} for y in sorted({r["year"] for r in energy["by_country"]})}},
        "campusSteps": campus_steps([*ran, *(r for r in timeline if r["date"] > today)]), "campusDue": due,
        "clusters": clusters(data["epoch_clusters"]),
        "designers": {**{k: v for k, v in curated["designers"].items() if k != "_readme"}, "reviewDue": curated["designers"]["reviewBy"] < today},
        "robots": robots(curated["robots"], data["hf_robots"], today),
        "divergence": divergence,
        "layers": layers,
        "control": control,
        "simulator": simulator(data["epoch_chips"], data["epoch_dc"]["timeline"],
                               {"name": top_model["name"], "org": top_model["org"], "flop": num(top_model["flop"])}, world),
        "sources": [{"id": k, **v, "dataTo": newest.get(k), **(dict(zip(("gives", "how", "every", "pages"), ABOUT[k])) if k in ABOUT else {})} for k, v in status.items()],
    }


def data_to(data: dict, today: str, adoption: list | None = None) -> dict[str, str]:
    """The newest figure in each source. A source fetched today can still end years ago."""
    top = lambda rows, key, ok=lambda r: True: max((str(r[key]) for r in rows if r[key] and str(r[key])[:10] <= today and ok(r)), default=None)  # noqa: E731
    series = lambda blocks: min(b[-1][0] for b in blocks.values())  # noqa: E731
    d = data
    out = {
        "epoch_dc": today,  # Epoch describes the present; planned steps are kept apart
        "epoch_chips": top(d["epoch_chips"]["cumulative"], "end"),
        "epoch_hardware": top(d["epoch_hardware"], "date"),
        "epoch_models": top(d["epoch_models"], "date"),
        "epoch_bench": min(top(d["epoch_bench"][k], "date") for k in ("eci", "metr", "arc")),
        "epoch_companies": top(d["epoch_companies"], "date", lambda r: num(r["revenue"])),
        "epoch_components": top(d["epoch_components"], "end", lambda r: num(r["hbm"])),
        "epoch_owners": top(d["epoch_owners"], "end", lambda r: not r["notes"].startswith("Incomplete")),
        "epoch_users": top(d["epoch_users"], "date"),
        "epoch_clusters": top(d["epoch_clusters"], "date"),
        "epoch_imports": top(d["epoch_imports"], "quarter"),
        "bls_ppi": min(d["bls_ppi"][k][-1][0] for k in ("storage", "transformers")),
        "owid_energy": top(d["owid_energy"]["generation"], "year"),
        "owid_invest": top(d["owid_invest"], "year"),
        "owid_storage": top(d["owid_storage"], "year"),
        "peeringdb": d["peeringdb"][-1][0],
        "npm": series(d["npm"]), "pypi": series(d["pypi"]),
        "aei": min(d["aei"][k]["month"] for k in ("chat", "api"))[:7],
        "yc": max(y for y, c in d["yc"].items() if sum(c.values()) >= 300),
        "hf_open": d["hf_open"]["date"], "hf_robots": max(d["hf_robots"]),
        "microsoft": adoption[-1][0] if adoption else None,
    }
    return {k: v for k, v in out.items() if v}


def microsoft_status(path: Path, before: str) -> dict:
    """When the AI-use table was really fetched, and whether the last try worked. Written by run_pipeline.refresh.

    `before` dates copies saved before fetch times were recorded."""
    meta = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    error = meta.get("lastError")
    return {"fetchedAt": meta.get("fetchedAt", before), "status": "cached" if error else "live", "error": error}


def adoption_median(atlas_path: Path) -> list | None:
    """Unweighted median across countries, from the globe's bundle."""
    if not atlas_path.exists():
        return None
    countries = json.loads(atlas_path.read_text(encoding="utf-8")).get("countries", [])
    out = []
    for key, when in ((k, periods.end(k)) for k in (periods.periods(countries[0]) if countries else [])):
        vals = [c[key] for c in countries if c.get(key) is not None]
        if vals:
            out.append([when, statistics.median(vals)])
    return out or None


MAX_AGE_DAYS = 14  # two weekly cycles; older copies are reported, but one dead source never stops the site
SHARE_POINTS = 15


def watched(bundle: dict) -> dict[str, tuple[float, float, float]]:
    """Figures compared between builds: value, lowest and highest believable next value.

    Totals to date hardly ever fall, but a new quarter can add 25% and a new model record 45%, so rises get more room."""
    m, out = bundle["market"], {}
    ratio = lambda v, down, up: (v, v * down, v * up)  # noqa: E731
    for x in bundle["layers"]:
        if not x.get("signed"):
            out[f"layer/{x['id']}"] = ratio(x["value"], 0.8, 1.6)
    for r in m["powers"]["rows"]:
        for side in ("us", "china"):
            out[f"powers/{r['name']}/{side}"] = (r[side], r[side] - SHARE_POINTS, r[side] + SHARE_POINTS)
    for r in m["labRevenue"]:
        out[f"revenue/{r['name']}"] = ratio(r["to"], 0.5, 4)
    for r in [*m["developers"]["models"], *m["developers"]["rows"]]:
        out[f"installs/{r['name']}"] = ratio(r["js"] + r["py"], 0.3, 4)
    return out


def moved(bundle: dict, previous: dict) -> list[str]:
    before = watched(previous)
    return [f"{key}: headline moved {before[key][0]:g} -> {value:g}" for key, (value, _, _) in watched(bundle).items()
            if key in before and not before[key][1] <= value <= before[key][2]]


def concerns(bundle: dict, previous: dict | None, today: str) -> list[str]:
    """Worth a look, but no reason to stop: old copies and figures that disappeared."""
    limit = (date.fromisoformat(today) - timedelta(days=MAX_AGE_DAYS)).isoformat()
    out = [f"{s['id']}: last good copy is from {s['fetchedAt'][:10]}" for s in bundle["sources"] if s["fetchedAt"][:10] < limit]
    return out + ([f"{k}: missing since the last build" for k in sorted(set(watched(previous)) - set(watched(bundle)))] if previous else [])


def validate(bundle: dict, previous: dict | None, today: str) -> list[str]:
    """Problems that should stop a publish."""
    problems = []
    for layer in bundle["layers"]:
        if not math.isfinite(layer["value"]) or (layer["value"] <= 0 and not layer.get("signed")):
            problems.append(f"{layer['id']}: bad headline {layer['value']}")
        for c in layer["charts"]:
            if not c["series"] and not c.get("bars"):
                problems.append(f"{c['id']}: empty chart")
            for s in c["series"]:
                dates = [p[0] for p in s["points"]]
                if len(dates) < 2:
                    problems.append(f"{c['id']}/{s['name']}: fewer than two points")
                if dates != sorted(dates):
                    problems.append(f"{c['id']}/{s['name']}: dates out of order")
                if dates and not s.get("projected") and dates[-1] > today:
                    problems.append(f"{c['id']}/{s['name']}: observation dated in the future")
                if any(not math.isfinite(p[1]) or p[1] < 0 for p in s["points"]):
                    problems.append(f"{c['id']}/{s['name']}: invalid value")
    if len(bundle["electricity"]["twh"]) < 150:
        problems.append(f"electricity: only {len(bundle['electricity']['twh'])} countries")
    problems += market_problems(bundle["market"], today)
    for c in bundle["control"]:
        if sum(v for _, v in c["shares"]) > 100.5:
            problems.append(f"{c['id']}: shares exceed 100%")
    if previous:
        problems += moved(bundle, previous)
    return problems


def snapshot(bundle: dict, history: Path, today: str) -> list[dict]:
    """Write today's headline snapshot; return moves against the newest one at least 7 days old."""
    history.mkdir(parents=True, exist_ok=True)
    now = {x["id"]: {"value": x["value"], "unit": x["unit"], "asOf": x["asOf"]} for x in bundle["layers"]}
    (history / f"{today}.json").write_text(json.dumps({"date": today, "layers": now}, indent=1) + "\n", encoding="utf-8")
    cutoff = (date.fromisoformat(today) - timedelta(days=7)).isoformat()
    older = sorted(p for p in history.glob("*.json") if p.stem <= cutoff)
    if not older:
        return []
    then = json.loads(older[-1].read_text(encoding="utf-8"))["layers"]
    return [{"id": k, "since": older[-1].stem, "from": then[k]["value"], "to": v["value"], "unit": v["unit"]}
            for k, v in now.items() if k in then and then[k]["unit"] == v["unit"] and then[k]["value"] != v["value"]]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    today = datetime.now(timezone.utc).date().isoformat()
    out = ROOT / "public" / "data" / "stack.json"
    print("-> Fetching stack sources..." if not args.offline else "-> Using cached stack sources...")
    data, status = load_all(ROOT / "data" / "stack" / "cache", offline=args.offline, force=args.force)
    adoption = adoption_median(ROOT / "public" / "data" / "atlas.json")
    if adoption:
        status["microsoft"] = {"name": "Microsoft AI Economy Institute, AI Diffusion", "url": "https://github.com/microsoft/ai-diffusion-report",
                               "license": "see source", **microsoft_status(ROOT / "data" / "cache" / "adoption.json", json.loads((ROOT / "public/data/atlas.json").read_text())["as_of_ts"])}
    if status["epoch_dc"]["status"] == "live":
        save_forecasts(remember(data["epoch_dc"]["timeline"], today, load_forecasts()))
    curated = json.loads((ROOT / "data" / "stack" / "curated.json").read_text(encoding="utf-8"))
    atlas = ROOT / "public" / "data" / "atlas.json"
    countries_ai = json.loads(atlas.read_text(encoding="utf-8")).get("countries", []) if atlas.exists() else []
    bundle = build(data, status, curated, adoption, today, countries_ai)

    previous = json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
    problems = validate(bundle, previous, today)
    if problems and not args.force:
        print("REFUSED to publish:\n  - " + "\n  - ".join(problems))
        return 1
    bundle["changes"] = snapshot(bundle, ROOT / "data" / "stack" / "history", today)
    out.write_text(json.dumps(bundle, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    cached = [s["id"] for s in bundle["sources"] if s["status"] == "cached"]
    due = [c["id"] for c in bundle["control"] if c["reviewDue"]] + [k for k in ("market", "robots", "designers") if bundle[k]["reviewDue"]]
    print(f"OK: {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB) | cached: {cached or 'none'} | curated due for review: {due or 'none'}")
    print("   " + bundle["headline"])
    prefix = "::warning::" if os.environ.get("GITHUB_ACTIONS") else "Warning: "
    for c in concerns(bundle, previous, today):
        print(prefix + c)
    return 0


if __name__ == "__main__":
    sys.exit(main())
