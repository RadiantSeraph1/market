"""Joins the design sources into one file: ../prototype.html. Run: python3 build.py"""
import base64, json, pathlib, re
H = pathlib.Path(__file__).parent
b64 = lambda p, t: f"data:{t};base64," + base64.b64encode((H / p).read_bytes()).decode()
icons = {p.stem: "".join(re.findall(r"<path[^>]*/?>(?:</path>)?", p.read_text())) for p in sorted((H / "icons").glob("*.svg"))}
photos = {i: b64(f"photos/d0{i}.webp", "image/webp") for i in range(1, 10)}
css = (H / "style.css").read_text().replace("__BOWLBY__", b64("fonts/bowlby.woff2", "font/woff2")).replace("__HANKEN__", b64("fonts/hanken.woff2", "font/woff2"))
svg = lambda n: b64(f"icons/{n}.svg", "image/svg+xml")
css = css.replace("__CHECK__", svg("check-circle")).replace("__WARN__", svg("warning"))
js = (H / "screens.js").read_text().replace("__ICONS__", json.dumps(icons)).replace("__PHOTOS__", json.dumps(photos)) + (H / "actions.js").read_text()
html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>DwaLive prototype</title><style>{css}</style></head><body>
<div id="stage"><main id="frame"><div id="app" style="display:contents"></div><div id="sheet"></div><div id="toast" role="status" aria-live="polite"></div></main>
<aside id="panel" aria-label="Preview controls"></aside></div><button id="open" type="button">Prototype controls: buyer, seller and more</button>
<script>{js}</script></body></html>"""
(H.parent / "prototype.html").write_text(html)
print(len(html) // 1024, "KB")
