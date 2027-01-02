#!/usr/bin/env python3
"""Write self-contained copies of the built pages to local/, openable by double-click (no server).

Run after `npm run build`. Scripts, styles and data are inlined; only web fonts load from the network.
"""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST, OUT = ROOT / "dist", ROOT / "local"
PAGES = {"index.html": ["stack.json", "atlas.json", "countries.geojson", "assets.geojson"],
         "kit.html": ["stack.json", "countries.geojson"],
         "atlas.html": ["atlas.json", "countries.geojson", "assets.geojson"]}
SHIM = "const D=%s,F=window.fetch;window.fetch=(u,o)=>{const k=String(u).split('/').pop();return k in D?Promise.resolve(new Response(JSON.stringify(D[k]))):F(u,o)};"


def inline_chunks(code: str) -> str:
    """Embed code that pages share as data: modules, following imports as deep as they go."""
    # The polyfill chunk only helps preloading, which an inlined page does not use.
    code = re.sub(r'import\s*"\./modulepreload-polyfill[^"]*";?', "", code)

    def embed(m: re.Match) -> str:
        chunk = inline_chunks((DIST / "assets" / m[2]).read_text(encoding="utf-8"))
        return f'{m[1]}"data:text/javascript;base64,{base64.b64encode(chunk.encode()).decode()}"'
    return re.sub(r'(import\s*(?:\{[^}]*\}\s*from\s*)?)"\./([\w.-]+\.js)"', embed, code)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for page, files in PAGES.items():
        html = (DIST / page).read_text(encoding="utf-8")
        data = {f: json.loads((DIST / "data" / f).read_text(encoding="utf-8")) for f in files}
        shim = SHIM % json.dumps(data, separators=(",", ":"), ensure_ascii=False)
        src = re.search(r'<script type="module"[^>]*src="\./([^"]+)"></script>', html)
        code = (DIST / src[1]).read_text(encoding="utf-8")
        code = inline_chunks(code)
        safe = lambda s: s.replace("</script", "<\\/script")  # noqa: E731
        html = html.replace(src[0], "")
        html = re.sub(r'\s*<script>[^<]*GTM-NG694RJW.*?</script>', "", html, flags=re.S)
        html = re.sub(r'\s*<link rel="(?:modulepreload|preload)"[^>]*>', "", html)
        html = re.sub(r'<link rel="stylesheet"[^>]*href="\./([^"]+)">',
                      lambda m: "<style>" + (DIST / m[1]).read_text(encoding="utf-8") + "</style>", html)
        html = re.sub(r'\s*<p class="note">Raw bundle:.*?</p>', "", html)
        html = re.sub(r'\s*<a class="icon-pill" href="\./feed\.xml".*?</a>', "", html, flags=re.S)
        tail = f"<script>{safe(shim)}</script><script type=\"module\">{safe(code)}</script></body>"
        head, _, rest = html.rpartition("</body>")
        (OUT / page).write_text(head + tail + rest, encoding="utf-8")
        print(f"{OUT / page} ({(OUT / page).stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
