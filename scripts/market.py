"""Who leads, what blocks, who holds the chips, what AI is used for and where products grow.

Pure functions over the fetched sources; build_stack.py assembles and validates the result.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, timedelta

import periods
from stack_sources import FRAMEWORKS, MODEL_SDKS, num

US_OWNERS = {"Google", "Microsoft", "Amazon", "Meta", "Oracle", "CoreWeave", "xAI"}
PARTS = (("hbm", "High-bandwidth memory"), ("packaging", "Advanced packaging"), ("logic", "Leading-edge wafers"))
# Directory fields too generic to say anything about a market.
VAGUE = {"B2B", "Consumer", "Industrials", "Other", "Unspecified"}


def region(country: str) -> str:
    return "us" if country.startswith("United States") and "Minor" not in country else "china" if country == "China" else "rest"


def split(items: list[tuple[str, float]], total: float | None = None) -> dict[str, float]:
    """Percent held by the US, China and everyone else."""
    out = {"us": 0.0, "china": 0.0, "rest": 0.0}
    for country, value in items:
        out[region(country)] += value
    if total:  # unlisted territories count as the rest of the world
        out["rest"] = total - out["us"] - out["china"]
    whole = total or sum(out.values())
    return {k: round(v / whole * 100, 1) for k, v in out.items()}


def latest_power(table: list[dict], since: str = "2023") -> dict[str, dict]:
    """Each country's newest electricity figure. Countries report at different speeds, so the years differ."""
    out: dict[str, dict] = {}
    for r in table:
        if r["year"] >= since and r["year"] > out.get(r["code"], {"year": ""})["year"]:
            out[r["code"]] = r
    return out


def abroad(items: list[tuple[str, float]], total: float | None = None) -> list[list]:
    """The three largest places outside the US and China, as percent of the whole."""
    sums: dict[str, float] = defaultdict(float)
    for country, value in items:
        sums[country] += value
    whole = total or sum(sums.values())
    rest = sorted(((c, v) for c, v in sums.items() if region(c) == "rest" and v > 0), key=lambda x: -x[1])
    return [[c, round(v / whole * 100, 1)] for c, v in rest[:3]]


def releases(eci: list[dict], keep: int) -> list[dict]:
    """The best-scoring releases: one per lab and day, because a lab often ships several sizes of one model at once."""
    out: dict[tuple[str, str], dict] = {}
    for r in sorted(eci, key=lambda r: (-num(r["eci"]), r["name"])):
        out.setdefault((r["org"], r["date"]), r)
    return list(out.values())[:keep]


def shared(rows: list[dict], field: str) -> list[tuple[str, float]]:
    """One vote per model, split evenly when several labs or countries made it together."""
    return [(name.strip(), 1 / len(names)) for r in rows for names in [r[field].split(",")] for name in names]


def powers(data: dict, campuses: dict[str, float], eci: list[dict], control: dict[str, dict], estimate: float | None = None) -> list[dict]:
    invest = data["owid_invest"]
    year = max(r["year"] for r in invest)
    usd = {r["entity"]: num(r["usd"]) for r in invest if r["year"] == year}
    us, china = usd["United States"] / usd["World"] * 100, usd["China"] / usd["World"] * 100
    imports = data["epoch_imports"]
    cn = next(r for r in imports if r["country"] == "China")
    grid = [(r["entity"], num(r["value"]) or 0) for r in latest_power(data["owid_energy"]["by_country"]).values()]
    world = num(data["owid_energy"]["generation"][-1]["value"])
    models = shared(releases(eci, 50), "country")
    chips = [(r["country"], num(r["h100e"])) for r in imports]
    hbm = dict(control["hbm"]["shares"])
    return [
        {"name": "Private AI investment", "note": f"{year}, ${usd['World'] / 1e9:.0f}bn worldwide", "source": "owid_invest",
         "us": round(us, 1), "china": round(china, 1), "rest": round(100 - us - china, 1),
         "others": [["Europe", round(usd["Europe"] / usd["World"] * 100, 1)]] if usd.get("Europe") else []},
        {"name": "AI campus power", "note": "Facility power running at tracked campuses" + (f", {estimate:.0f}% of it estimated by Epoch AI" if estimate else ""), "source": "epoch_dc", **split(list(campuses.items())), "others": abroad(list(campuses.items()))},
        {"name": "Top 50 AI models", "note": "By score on Epoch's index. One model per lab and release day; joint models are split", "source": "epoch_bench", **split(models), "others": abroad(models)},
        {"name": "AI chips received", "source": "epoch_imports", **split(chips), "others": abroad(chips),
         "note": f"By compute, to {imports[0]['quarter']}. China's estimate runs from {num(cn['low']) / 1e6:.1f}M to {num(cn['high']) / 1e6:.1f}M H100e"},
        {"name": "AI memory makers", "note": f"{control['hbm']['basis']}, by maker's home country", "source": None, "url": control["hbm"]["url"],
         "us": hbm["Micron"], "china": 0.0, "rest": round(hbm["SK hynix"] + hbm["Samsung"], 1), "others": [["South Korea", round(hbm["SK hynix"] + hbm["Samsung"], 1)]]},
        {"name": "Electricity", "note": "Generated in a year", "source": "owid_energy", **split(grid, world), "others": abroad(grid, world)},
        {"name": "EUV chipmaking machines", "note": "ASML, in the Netherlands, is the only maker", "source": None, "url": control["euv"]["url"],
         "us": 0.0, "china": 0.0, "rest": 100.0, "others": [["Netherlands", 100.0]]},
    ]


# Epoch calls the lab SpaceXAI, or SpaceXSI in the campus file since December 2026; readers know it as xAI.
LABS = {"SpaceXAI": "xAI (SpaceXAI)", "SpaceXSI": "xAI (SpaceXAI)", "xAI": "xAI (SpaceXAI)"}
FLOWS_SINCE = "2024-03-31"  # before this, Epoch covers only Nvidia and Google chips


def flows(rows: list[dict], end: str | None = None) -> dict:
    """Compute by designer and owner at one quarter; by default the last with no incomplete rows."""
    partial = {r["end"] for r in rows if r["notes"].startswith("Incomplete")}
    end = end or max(r["end"] for r in rows if r["end"] not in partial)
    links: dict[tuple[str, str], float] = defaultdict(float)
    for r in rows:
        if r["end"] == end and num(r["h100e"]):
            maker = "Huawei, Cambricon" if r["maker"] in ("Huawei", "Cambricon") else r["maker"]
            links[(maker, "China" if r["owner"].startswith("China") else r["owner"])] += num(r["h100e"])
    side = lambda i: sorted({k[i] for k in links}, key=lambda n: (n == "Other", -sum(v for k, v in links.items() if k[i] == n)))  # noqa: E731
    owners = side(1)
    return {"asOf": end, "total": round(sum(links.values())), "makers": side(0), "links": [[a, b, round(v)] for (a, b), v in links.items()],
            "owners": [{"name": {"Other": "Everyone else", **LABS}.get(o, o), "id": o, "region": "us" if o in US_OWNERS else "china" if o == "China" else "rest"} for o in owners]}


def lab_compute(rows: list[dict]) -> dict:
    years = sorted({r["date"] for r in rows})
    now, before = years[-1], years[-2]
    old = {r["lab"]: num(r["mid"]) for r in rows if r["date"] == before}
    out = [{"name": LABS.get(r["lab"], r["lab"].replace(" Superintelligence Labs", "")), "from": old.get(r["lab"]), "to": num(r["mid"])} for r in rows if r["date"] == now]
    return {"asOf": now, "before": before, "rows": sorted(out, key=lambda r: -r["to"])}


def lab_revenue(rows: list[dict], today: str) -> list[dict]:
    """Each lab's latest annualised revenue, with an earlier figure at least ten months older when there is one."""
    out = []
    for lab in sorted({r["company"] for r in rows}):
        pts = sorted((r["date"], num(r["revenue"]) / 1e9) for r in rows if r["company"] == lab and r["scope"] == "Full company" and num(r["revenue"]) and r["date"] <= today)
        if not pts:
            continue
        when, now = pts[-1]
        cut = (date.fromisoformat(when) - timedelta(days=300)).isoformat()
        old = next((p for p in reversed(pts) if p[0] <= cut), None)
        out.append({"name": LABS.get(lab, lab), "from": round(old[1], 3) if old else None, "fromDate": old[0] if old else None, "to": round(now, 3), "asOf": when})
    return sorted(out, key=lambda r: -r["to"])


def open_models(hub: dict, keep: int = 6) -> dict:
    """Share of downloads among the labs we follow. This is use of open models by anyone, not spending."""
    total = sum(r["downloads"] for r in hub["labs"])
    ranked = sorted(hub["labs"], key=lambda r: -r["downloads"])
    return {"asOf": hub["date"], "downloads": total, "labs": len(ranked), "shares": [[r["lab"], round(r["downloads"] / total * 100, 1)] for r in ranked[:keep]]}


def robots(desk: dict, months: dict[str, int], today: str) -> dict:
    """IFR's yearly count of factory robots, and robot models published in the open each month."""
    done = [[f"{m}-01", n] for m, n in sorted(months.items()) if m < today[:7]]
    china = next(n for iso, _, n in desk["installs"] if iso == "CHN") / desk["world"] * 100
    first = desk["density"][0]
    return {**{k: v for k, v in desk.items() if k != "reviewBy"}, "models": done, "modelsTotal": sum(months.values()), "chinaShare": round(china, 1), "reviewDue": desk["reviewBy"] < today,
            "headline": f"China installs {china:.0f}% of the world's new factory robots",
            "body": f"{first[0]} has the most per worker: {first[1]:,} for every 10,000 people in manufacturing."}


def squeeze(rows: list[dict]) -> dict:
    """Share of world supply of each chip part taken by the named AI chip designers."""
    # Upstream adds a new quarter before every designer has figures; wait for Nvidia, the largest buyer.
    ends = sorted({r["end"] for r in rows if r["designer"].upper() == "NVIDIA" and all(num(r[k]) for k, _ in PARTS)})
    series = [{"id": key, "name": name, "points": [[e, round(sum(num(r[key]) or 0 for r in rows if r["end"] == e and r["designer"] != "Other"), 1)] for e in ends]}
              for key, name in PARTS]
    nvidia = next(r for r in rows if r["end"] == ends[-1] and r["designer"].upper() == "NVIDIA")
    return {"asOf": ends[-1], "series": series, "nvidia": {key: round(num(nvidia[key]), 1) for key, _ in PARTS}}


def usage(aei: dict, keep: int = 10) -> dict:
    chat, api = aei["chat"]["topics"], aei["api"]["topics"]
    names = sorted(set(chat) & set(api), key=lambda n: -max(chat[n], api[n]))
    names = [n for n in names if not n.startswith("Other")][:keep]
    return {"month": aei["api"]["month"], "rows": [{"name": n, "from": chat[n], "to": api[n]} for n in sorted(names, key=lambda n: -(api[n] / chat[n]))]}


MIN_STARTUPS = 20  # below this many in the earlier year, a change in share is mostly chance


def startups(counts: dict[str, dict[str, int]]) -> dict:
    """Change in each field's share of Y Combinator companies over two years."""
    now = max(y for y, c in counts.items() if sum(c.values()) >= 300)
    before = str(int(now) - 2)
    total = {y: sum(counts[y].values()) for y in (now, before)}
    share = lambda y, f: round(counts[y].get(f, 0) / total[y] * 100, 1)  # noqa: E731
    fields = [f for f in {*counts[now], *counts[before]} if f not in VAGUE and max(counts[now].get(f, 0), counts[before].get(f, 0)) >= 12]
    moves = sorted(({"name": f, "from": share(before, f), "to": share(now, f)} for f in fields), key=lambda r: r["from"] - r["to"])
    return {"now": now, "before": before, "companies": total[now], "rows": moves[:6] + moves[-4:]}


def developers(npm: dict[str, list], pypi: dict[str, list]) -> dict:
    """Installs of each tool in 28 days, JavaScript and Python together.

    No growth: PyPI counts for nearly every package fell together in autumn 2026, so a trend would show automated traffic, not use."""
    def group(tools: dict) -> list[dict]:
        rows = []
        for name, (js, py) in tools.items():
            rows.append({"name": name, "js": sum(npm[p][-1][1] for p in js), "py": sum(pypi[p][-1][1] for p in py)})
        return sorted(rows, key=lambda r: -(r["js"] + r["py"]))
    return {"asOf": min(p[-1][0] for p in [*npm.values(), *pypi.values()]), "models": group(MODEL_SDKS), "rows": group(FRAMEWORKS)}


def market(data: dict, campuses: dict[str, float], eci: list[dict], curated: dict, countries: list[dict], today: str, estimate: float | None = None) -> dict:
    fixed = {c["id"]: c for c in curated["control"]}
    desk = curated["market"]
    lead = powers(data, campuses, eci, fixed, estimate)
    flow, tight, labs, topics, yc, dev = (flows(data["epoch_owners"]), squeeze(data["epoch_components"]), lab_compute(data["epoch_users"]),
                                          usage(data["aei"]), startups(data["yc"]), developers(data["npm"], data["pypi"]))
    now = {s["id"]: s["points"][-1][1] for s in tight["series"]}
    contest = [p for p in lead if p["us"] or p["china"]]
    wins = [p["name"] for p in contest if p["us"] > p["china"]]
    behind = [p["name"].lower() for p in contest if p["china"] > p["us"]]
    held = sum(v for _, o, v in flow["links"] if o in US_OWNERS)
    china = sum(v for _, o, v in flow["links"] if o == "China")
    apps = desk["appSpend"]
    outside = sorted((d for d in apps["domains"] if d[0] not in ("Coding", "Enterprise chatbots")), key=lambda d: -d[2])
    fastest, niche = outside[0], next(d for d in outside if d[0] not in apps["incumbentLed"])
    peak = max(tight["series"][1]["points"], key=lambda p: p[1])
    first = tight["series"][0]["points"][0]
    rise, code = yc["rows"][0], next(d for d in apps["domains"] if d[0] == "Coding")
    # Is the crowd already there? Compare with how many new startups chose the same field.
    total = {y: sum(data["yc"][y].values()) for y in (yc["now"], yc["before"])}
    part = {y: data["yc"][y].get(niche[0], 0) / total[y] * 100 for y in total}
    crowd = (f" Yet only {part[yc['now']]:.1f}% of new Y Combinator companies target it, down from {part[yc['before']]:.1f}% in {yc['before']}."
             if data["yc"][yc["before"]].get(niche[0], 0) >= MIN_STARTUPS and 0 < part[yc["now"]] < part[yc["before"]] else "")
    abroad = sorted((r for r in data["epoch_imports"] if region(r["country"]) == "rest"), key=lambda r: -num(r["h100e"]))[:8]
    # French Guiana is part of France, and the globe draws it that way.
    users = sorted((c for c in countries if c.get("adoption_latest") is not None and c["iso3"] != "GUF"), key=lambda c: -c["adoption_latest"])[:8]
    return {
        "powers": {"rows": lead, "headline": f"The US leads China on {len(wins)} of {len(contest)} measures"
                   + (f". China leads on {' and '.join(behind)}." if behind else ".")},
        "abroad": {"asOf": data["epoch_imports"][0]["quarter"], "chips": [{"name": r["country"], "value": round(num(r["h100e"]))} for r in abroad],
                   "all": [{"name": r["country"], "value": round(num(r["h100e"]))} for r in sorted(data["epoch_imports"], key=lambda r: -num(r["h100e"])) if num(r["h100e"]) > 0],
                   "use": [{"name": c["name"], "value": c["adoption_latest"]} for c in users]},
        "squeeze": {**tight, "headline": f"Four chip designers took {now['hbm']:.0f}% of the world's fastest memory in {quarter(tight['asOf'])}",
                    "body": f"Nvidia, Google, Amazon and AMD took {first[1]:.0f}% in early 2024. Advanced packaging peaked at {peak[1]:.0f}% and was {now['packaging']:.0f}% in {quarter(tight['asOf'])}. Leading-edge wafers are not the limit: AI used {now['logic']:.0f}%."},
        "flows": {**flow, "history": [flows(data["epoch_owners"], q) for q in sorted({r["end"] for r in data["epoch_owners"]}) if FLOWS_SINCE <= q <= flow["asOf"]], "usShare": round(held / flow["total"] * 100, 1), "chinaShare": round(china / flow["total"] * 100, 1),
                  "headline": f"{len({o for _, o, _ in flow['links']} & US_OWNERS)} US companies own {held / flow['total'] * 100:.0f}% of tracked AI compute. China owns {china / flow['total'] * 100:.0f}%."},
        "labs": labs, "usage": {**topics, "headline": "People ask Claude to write. Software asks it to work." if max(topics["rows"], key=lambda r: r["from"])["name"].startswith("Content")
                  else "What people ask Claude for is not what software asks for."},
        "domains": {**apps, "headline": f"Coding is the biggest market. {fastest[0]} grows fastest outside it."},
        "openings": [
            {"title": f"Crowded: {code[0].lower()}", "text": f"${code[1]:.0f}bn a year and up {code[2]}×, but Claude Code and Codex take {apps['labsShareOfCoding']}% of it."},
            *([{"title": f"Contested: {fastest[0].lower()}", "text": f"${fastest[1]}bn and up {fastest[2]}×, the fastest outside coding. Established software firms still lead it."}] if fastest != niche else []),
            {"title": f"Open: {niche[0].lower()}", "text": f"${niche[1]}bn and up {niche[2]}×, the fastest category where startups lead." + crowd},
            {"title": f"Early: {rise['name'].lower()}", "text": f"{rise['to']:g}% of {yc['now']} Y Combinator companies, up from {rise['from']:g}% in {yc['before']}."}],
        "niche": {"name": niche[0], "growth": niche[2]}, "modelShare": desk["modelShare"], "vc": desk["vc"], "companies": desk["companies"], "companiesLeftOut": desk["companiesLeftOut"], "labRevenue": lab_revenue(data["epoch_companies"], today), "openModels": open_models(data["hf_open"]), "startups": yc, "developers": dev,
        "reviewDue": desk["reviewBy"] < today,
    }


def quarter(day: str) -> str:
    """'2025-12-31' -> 'Q4 2025'"""
    return f"Q{(int(day[5:7]) + 2) // 3} {day[:4]}"


def problems(m: dict, today: str) -> list[str]:
    out = [f"powers/{p['name']}: shares sum to {p['us'] + p['china'] + p['rest']:.1f}" for p in m["powers"]["rows"] if abs(p["us"] + p["china"] + p["rest"] - 100) > 1]
    out += [f"squeeze/{s['name']}: share above 100%" for s in m["squeeze"]["series"] if any(v > 100.5 or v <= 0 for _, v in s["points"])]
    out += [f"{k}: too few rows" for k in ("labs", "usage", "startups", "developers") if len(m[k]["rows"]) < 3]
    if m["flows"]["asOf"] > today or m["flows"]["total"] <= 0:
        out.append("flows: bad total or date")
    return out


def story(m: dict, countries: list[dict], campus_gw: list, plan_gw: list, yearly: float, recent: float, world_twh: float, task_cost: list, yc: dict, today: str) -> dict:
    """The findings on the front page. Each one crosses at least two sources.

    `yearly` is campus growth since the first comparable quarter, `recent` over the last twelve months."""
    rows = {r["name"]: r for r in m["powers"]["rows"]}
    chips, grid = rows["AI chips received"], rows["Electricity"]
    split_race = chips["us"] > chips["china"] and grid["china"] > grid["us"]

    # French Guiana is part of France, and the globe draws it that way.
    users = sorted(((c["name"], c["iso3"], c["adoption_latest"]) for c in countries if c.get("adoption_latest") is not None and c["iso3"] != "GUF"), key=lambda c: -c[2])
    rank = {iso: i + 1 for i, (_, iso, _) in enumerate(users)}

    names = periods.periods(countries[0]) if countries else []
    period = periods.label(names[-1]) if names else ""

    share = lambda gw: gw * 8.76 / world_twh * 100  # noqa: E731  GW running all year, as a share of world output
    now = share(campus_gw[-1][1])
    limit = 10.0
    until = lambda pace: math.log(limit / now) / math.log(pace) if pace > 1.05 else None  # noqa: E731
    wait, other = until(recent), until(yearly)  # the line follows the last year; the longer average gives the other end of the range
    start = date.fromisoformat(today)
    held = [[(start + timedelta(days=round(365.25 * wait * i / 24))).isoformat(), round(now * recent ** (wait * i / 24), 3)] for i in range(25)] if wait else []
    last = [p for p in plan_gw if not held or p[0] <= held[-1][0]][-1]

    fields = {"Coding": ["Engineering, Product and Design"], "Healthcare": ["Healthcare", "Healthcare IT", "Healthcare Services"], "Legal": ["Legal"],
              "Sales": ["Sales"], "Marketing": ["Marketing"], "HR": ["Human Resources", "Recruiting and Talent"]}
    y0, y1 = m["startups"]["before"], m["startups"]["now"]
    part = lambda y, names: sum(yc[y].get(n, 0) for n in names) / sum(yc[y].values()) * 100  # noqa: E731
    demand = {d[0]: d[2] for d in m["domains"]["domains"]}
    count = lambda y, names: sum(yc[y].get(n, 0) for n in names)  # noqa: E731
    gap = [{"name": n, "from": count(y0, f), "to": count(y1, f), "few": count(y0, f) < MIN_STARTUPS, "demand": demand[n], "before": round(part(y0, f), 1), "now": round(part(y1, f), 1), "founders": round((part(y1, f) / part(y0, f) - 1) * 100)}
           for n, f in fields.items() if n in demand and part(y0, f)]
    left = max((g for g in gap if g["founders"] < 0 and not g["few"] and g["name"] != "Coding"), key=lambda g: g["demand"], default=None)
    cheaper = task_cost[0][1] / task_cost[-1][1]
    apps = m["domains"]
    return {
        "race": {"headline": "America has the chips. China has the power." if split_race else "Chips and power sit in different places.",
                 "body": f"China makes {grid['china'] / grid['us']:.1f}× as much electricity as the US, but receives about 1/{chips['us'] / chips['china']:.0f} as many AI chips.",
                 "chips": {"us": chips["us"], "china": chips["china"]}, "power": {"us": grid["us"], "china": grid["china"]}},
        "use": {"period": period, "headline": f"The country building AI ranks {ordinal(rank['USA'])} in using it." if rank["USA"] > 1 else "The US builds the most AI, and uses it most.",
                "body": f"{'The ' if users[0][0].startswith('United') else ''}{users[0][0]} leads with {users[0][2]:.0f}% of working-age people, Microsoft estimates. The US is at {next(c[2] for c in users if c[1] == 'USA'):.0f}%"
                        + (f", and China is {ordinal(rank['CHN'])} at {next(c[2] for c in users if c[1] == 'CHN'):.0f}%." if "CHN" in rank else "."),
                "countries": [list(c) for c in users]},
        "wall": {"headline": "AI cannot keep growing like this." if wait and wait < 6 else "Power is keeping up with AI, for now.", "now": round(now, 2), "limit": limit, "years": round(wait, 1) if wait else None, "range": sorted(round(w, 1) for w in (wait, other) if w),
                 "body": f"At full power, tracked AI campuses would use {now:.1f}% of the world's electricity. At the pace of the last twelve months, {recent:.1f}× a year, they would need {limit:.0f}% in {wait:.1f} years"
                         + (f"; at the average pace since early 2024, {yearly:.1f}×, in {other:.1f}" if other and abs(other - wait) >= 0.3 else "") + f". Announced plans reach {share(last[1]):.1f}% by then." if wait else "",
                 "series": [{"name": "So far", "points": [[d, round(share(v), 4)] for d, v in campus_gw]}, {"name": "If the pace held", "points": held, "projected": True},
                            {"name": "Announced", "points": [[d, round(share(v), 4)] for d, v in plan_gw if not held or d <= held[-1][0]], "projected": True}]},
        "price": {"headline": "AI got cheaper. The bill went up." if cheaper > 1 and apps["totalBn"] > apps["previousBn"] else "The price of AI and what companies spend.", "cheaper": round(cheaper), "since": task_cost[0][0], "spend": round(apps["totalBn"] / apps["previousBn"], 1), "spendBn": [apps["previousBn"], apps["totalBn"]],
                  "body": f"The same reasoning task costs {cheaper:.0f}× less than in {date.fromisoformat(task_cost[0][0]):%B %Y}. Menlo Ventures estimates that companies spend {apps['totalBn'] / apps['previousBn']:.0f}× as much on AI products as a year ago."},
        "gap": {"headline": f"Spending on {left['name'].lower()} AI is growing. Its share of new startups is shrinking." if left else "Where buyers and founders disagree.",
                "body": f"Spending on {left['name'].lower()} AI grew {left['demand']}× in a year, while its share of new Y Combinator startups fell from {left['before']}% to {left['now']}% ({left['from']} companies in {y0}, {left['to']} in {y1})." if left else f"No field with at least {MIN_STARTUPS} startups in {y0} lost share while its buyers spent more.",
                "before": y0, "now": y1, "rows": gap},
    }


def ordinal(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"
