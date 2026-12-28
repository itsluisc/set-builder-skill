"""Make a single offline page. Picture paths start beside the input file."""
import argparse
import base64
import hashlib
from html import escape
import io
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit


def esc(value):
    return "" if value is None else escape(str(value))


def tag(name, value):
    return f"<{name}>{esc(value)}</{name}>" if esc(value) else ""


def link(url, label):
    try:
        parts = urlsplit(url or "")
        if parts.scheme in ("http", "https") and parts.hostname and not any(c.isspace() for c in url):
            return f'<a href="{esc(url)}">{esc(label)}</a>'
    except ValueError:
        pass
    return ""


def sips_jpeg(path):
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "picture.jpg"
        subprocess.run(["sips", "-Z", "1400", "-s", "format", "jpeg", str(path),
                        "--out", str(out)], check=True, stdout=subprocess.DEVNULL)
        data = out.read_bytes()
    return bare_jpeg(data)


def bare_jpeg(data):
    """The same picture without its notes: place, date, camera."""
    if data[:2] != b"\xff\xd8":
        raise ValueError("Not a JPEG.")
    # Keep only what draws the picture, and stop at its end: phones hide a second picture, with the place in it, behind it.
    clean, pos = bytearray(data[:2]), 2
    while pos + 4 <= len(data) and data[pos] == 255:
        marker = data[pos + 1]
        end = pos + 2 + int.from_bytes(data[pos+2:pos+4], "big")
        if marker == 0xda:
            while end + 1 < len(data) and (data[end] != 255 or data[end+1] in (0, 255) or 0xd0 <= data[end+1] <= 0xd7):
                end += 1
        if not (0xe0 <= marker <= 0xef or marker == 0xfe):
            clean.extend(data[pos:end])
        pos = end
        if data[pos:pos+2] == b"\xff\xd9":
            return bytes(clean) + b"\xff\xd9"
    raise ValueError("Could not read the picture.")


def bare_png(data):
    """The same picture without its notes."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Not a PNG.")
    clean, pos = bytearray(data[:8]), 8
    while pos + 12 <= len(data):
        end = pos + 12 + int.from_bytes(data[pos:pos+4], "big")
        if data[pos+4:pos+8] in (b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND", b"sRGB", b"gAMA"):
            clean.extend(data[pos:end])
        pos = end
    return bytes(clean)


def as_is(path):
    """Nothing here can resize pictures. Use them the way they are, without their notes."""
    data = path.read_bytes()
    if data[:2] == b"\xff\xd8":
        kept = bare_jpeg(data), "jpeg"
    elif data[:4] == b"\x89PNG":
        kept = bare_png(data), "png"
    else:
        print(f"{path.name}: LEFT OUT of the page. Save it as JPG or PNG, or install Pillow.", file=sys.stderr)
        return None, ""
    print(f"{path.name}: used at full size. Install Pillow if it lies on its side.", file=sys.stderr)
    return kept


def picture(root, name, alt):
    if not name:
        return ""
    path = (root / name).resolve()
    if not path.is_file():
        return ""
    kind = "jpeg"
    try:
        from PIL import Image, ImageOps
    except ImportError:
        if shutil.which("magick"):
            data = subprocess.check_output(["magick", str(path) + "[0]", "-auto-orient",
                                            "-thumbnail", "1400x1400>", "-strip", "-quality", "86", "jpeg:-"])
        elif shutil.which("sips"):
            data = sips_jpeg(path)
        else:
            data, kind = as_is(path)
            if not data:
                return ""
    else:
        with Image.open(path) as source:
            image = ImageOps.exif_transpose(source)
            image.thumbnail((1400, 1400), getattr(Image, "Resampling", Image).LANCZOS)
            out = io.BytesIO()
            image = image.convert("RGB")
            image.info.clear()
            image.save(out, "JPEG", quality=86)
            data = out.getvalue()
    return f'<img alt="{esc(alt)}" src="data:image/{kind};base64,{base64.b64encode(data).decode()}">'


def comparison(root, scene):
    before = picture(root, scene.get("before"), "Before")
    after = picture(root, scene.get("after"), "After")
    if not before or not after:
        return before + after
    return f'''<div class="compare">{after}<div class="before">{before}</div>
    <b>Before</b><b>After</b><span></span>
    <input type="range" value="50" aria-label="Compare before and after: {esc(scene.get('name'))}"></div>'''


def plan(scene, spots):
    room = scene.get("room") or {}
    w, d = room.get("width"), room.get("depth")
    if not w or not d or min(w, d) <= 0:
        return ""
    scale = min(268 / w, 440 / d)
    width, height = w * scale, d * scale
    svg = [f'<svg role="img" aria-label="Floor plan from above, north at the top" '
           f'viewBox="-44 -44 {width+88} {height+88}">',
           f'<rect width="{width}" height="{height}" fill="#fff4dc" stroke="#2b1c08" stroke-width="2"/>']
    walls = room.get("walls") or {}
    for key, x, y, turn in (("north", width/2, -22, 0), ("south", width/2, height+22, 0),
                            ("west", -22, height/2, -90), ("east", width+22, height/2, 90)):
        if walls.get(key):
            svg.append(f'<text transform="translate({x} {y}) rotate({turn})" y="5">{esc(walls[key])}</text>')
    points, pins = {}, []
    for i, spot in enumerate(spots, 1):
        if spot.get("x") is None or spot.get("z") is None:
            continue
        x, y = float(spot["x"]) * scale, float(spot["z"]) * scale
        points[spot.get("id")] = x, y
        pins.append(f'<g transform="translate({x} {y})"><circle r="12"/>'
                    f'<text fill="#fff4dc" y="5">{i}</text></g>')
    if "seat" in points:
        x, y = points["seat"]
        bearings = {}
        radius = 34
        for key, color in (("camera", "#2b1c08"), ("light", "#a8500c")):
            if key in points:
                a, b = points[key]
                svg.append(f'<line x1="{x}" y1="{y}" x2="{a}" y2="{b}" stroke="{color}" stroke-width="3"/>')
                bearings[key] = math.atan2(b-y, a-x)
                radius = min(radius, math.hypot(a-x, b-y) * .62)
        if len(bearings) == 2:
            start, end = bearings["camera"], bearings["light"]
            sweep = math.atan2(math.sin(end-start), math.cos(end-start))

            def arc(angle, r):
                return x + r * math.cos(angle), y + r * math.sin(angle)

            a, b = arc(start, radius)
            c, e = arc(end, radius)
            svg.append(f'<path d="M{a} {b} A{radius} {radius} 0 0 {int(sweep>0)} {c} {e}" '
                       'fill="none" stroke="#a8500c" stroke-width="2"/>')
            angle = (scene.get("light") or {}).get("angle")
            if angle is not None:
                a, b = arc(start + sweep/2, radius+19)
                svg.append(f'<text x="{a}" y="{b+5}" fill="#a8500c">{esc(angle)}°</text>')
    return "".join(svg + pins) + "</svg>"


def spot_row(spot):
    status = {"photo": "You have it", "said": "You said you have it", "buy": "To get"}
    detail = "".join(tag(t, spot.get(k)) for t, k in
                     [("b", "title"), ("strong", "big"), ("p", "small"), ("span", "item")])
    return "<li>" + detail + tag("small", status.get(spot.get("have"))) + "</li>"


def shopping(item):
    prices = ["$" + str(item[k]) for k in ("low", "high") if item.get(k) not in (None, "")]
    name = item.get("name")
    title = link(item.get("link"), name or "View item") or tag("b", name)
    body = title + tag("strong", " to ".join(prices)) + tag("p", item.get("why"))
    return "<li>" + body + "</li>" if body else ""


def group(title, body, element="ul"):
    return tag("h3", title) + f"<{element}>{body}</{element}>" if body else ""


def scene_html(root, scene, index):
    body = tag("small", scene.get("kicker")) + tag("h2", scene.get("name"))
    body += tag("p", scene.get("line")) + tag("b", scene.get("cost")) + comparison(root, scene)
    shot = picture(root, scene.get("shot"), f"What the phone records: {scene.get('name') or 'this set'}")
    if shot:
        body += f'<div class="phone">{shot}<p><b>How it looks when you post it.</b> This is what the phone records from the camera spot.</p></div>'
    spots = [s for s in scene.get("spots") or [] if s and set(s) - {"id"}]
    drawing = plan(scene, spots)
    light = scene.get("light") or {}
    angle = light.get("angle")
    caption = (str(angle) + "° " if angle is not None else "") + (light.get("side") or "")
    if caption:
        drawing += tag("b", "Main light: " + caption)
    rows = "".join(map(spot_row, spots))
    if drawing and rows:
        body += f'<div class="layout"><div>{drawing}</div>{group("Where things go", rows, "ol")}</div>'
    else:
        body += drawing + group("Where things go", rows, "ol")
    steps = ""
    for i, step in enumerate(scene.get("steps") or []):
        text = tag("b", step.get("title")) + tag("span", step.get("detail"))
        if text:
            steps += f'<label><input type="checkbox" id="step-{index}-{i}"><span>{text}</span></label>'
    if steps:
        body += f"<details><summary>Set it up, step by step</summary>{steps}</details>"
    body += group("Shopping list", "".join(map(shopping, scene.get("buy") or [])))
    return f'<section id="set-{index}">{body}</section>' if body else ""


STYLE = """
*{box-sizing:border-box}
body{margin:0;background:#dba732;color:#2b1c08;font:17px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:1100px;margin:auto;padding:clamp(12px,4vw,44px)}
header{padding:4vw 2vw}h1,h2,h3,strong{font-weight:900;line-height:1.05;letter-spacing:-.035em;margin:.25em 0}
h1{font-size:clamp(42px,8vw,94px)}h2{font-size:clamp(32px,5vw,62px)}h3{font-size:26px;margin-top:1em}
section{background:#fff4dc;border-radius:24px;padding:clamp(16px,4vw,42px);margin:18px 0}
p{margin:.4em 0;max-width:62ch}small,a{color:#a8500c;font-weight:750}
small,strong,label span span,li>span{display:block}strong{font-size:22px}
img,svg{display:block;width:100%;border-radius:14px}svg{max-width:440px;margin:auto;fill:#2b1c08;text-anchor:middle;font:bold 14px system-ui}
img,.layout{margin:20px 0}.compare{--pos:50%;position:relative;overflow:hidden;border-radius:14px;margin:22px 0}
.compare img{margin:0;border-radius:0}.before,.compare input{position:absolute;inset:0;width:100%;height:100%;margin:0}
.before{clip-path:inset(0 calc(100% - var(--pos)) 0 0)}.before img{height:100%;object-fit:cover}
.compare b{position:absolute;top:10px;left:10px;background:#2b1c08;color:#fff4dc;padding:4px 10px;border-radius:20px;font-size:14px}
.compare b+b{left:auto;right:10px}.compare span{position:absolute;top:0;bottom:0;left:var(--pos);width:3px;background:#fff4dc}
.compare span:after{content:"‹ ›";position:absolute;top:50%;transform:translate(-50%,-50%);background:#fff4dc;border-radius:50%;width:42px;text-align:center;font:bold 24px/42px system-ui}
.compare input{opacity:0;cursor:ew-resize;touch-action:pan-y}
.compare:focus-within{outline:4px solid #a8500c;outline-offset:3px}
ol,ul{padding-left:22px}li,label{padding:10px 0}li::marker{font-weight:900}
label{display:flex;gap:12px;cursor:pointer;border-bottom:1px solid #2b1c0830}
input[type=checkbox]{width:22px;height:22px;flex:none;accent-color:#a8500c}
nav{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}nav a{background:#2b1c08;color:#fff4dc;padding:11px 18px;border-radius:99px;text-decoration:none}
summary{font-weight:900;font-size:20px;background:#2b1c08;color:#fff4dc;border-radius:14px;padding:15px 18px;margin:18px 0 8px;cursor:pointer}section{scroll-margin-top:12px}
@media(min-width:760px){.layout{display:grid;grid-template-columns:1fr 1fr;gap:32px;align-items:center}.layout>div{grid-row:1/3}.layout h3,.layout ol{margin:0}}
.phone{display:grid;gap:14px;justify-items:center;margin:22px 0}.phone img{width:min(100%,300px);margin:0;border:7px solid #2b1c08;border-radius:34px}
@media(prefers-reduced-motion:reduce){*{transition:none;animation:none}}
"""
SCRIPT = """
for (const slider of document.querySelectorAll('input[type=range]')) {
  const draw = () => slider.parentNode.style.setProperty('--pos', slider.value + '%');
  slider.oninput = draw;
  draw();
}
for (const box of document.querySelectorAll('input[type=checkbox]')) {
  const key = 'set:' + document.body.dataset.page + ':' + box.id;
  try { box.checked = localStorage.getItem(key) === '1'; } catch {}
  box.onchange = () => { try { localStorage.setItem(key, box.checked ? '1' : '0'); } catch {} };
}
"""


def render(data, root):
    title = data.get("title")
    key = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()[:16]
    header = tag("small", data.get("person")) + tag("h1", title) + tag("p", data.get("intro"))
    sets = data.get("sets") or []
    if len(sets) > 1:
        jumps = "".join(f'<a href="#set-{i}">{esc(s.get("name") or s.get("kicker") or i + 1)}</a>' for i, s in enumerate(sets))
        header += f"<nav>{jumps}</nav>"
    body = f"<header>{header}</header>" if header else ""
    look = data.get("look") or {}
    intro = tag("h2", look.get("name")) + tag("p", look.get("line"))
    intro += picture(root, look.get("image"), "The look") + link(look.get("url"), "See the reference")
    intro += group("Why it works", "".join(tag("li", v) for v in data.get("why") or []))
    if intro:
        body += f"<section>{intro}</section>"
    body += "".join(scene_html(root, s, i) for i, s in enumerate(sets))
    body += group("From other rooms", "".join(tag("li", v) for v in data.get("things") or []))
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>{esc(title) or "Set Builder"}</title><style>{STYLE}</style></head>
<body data-page="{key}"><main>{body}<footer>Sizes and prices are estimates.</footer></main>
<script>{SCRIPT}</script></body></html>'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, nargs="?")
    args = parser.parse_args()
    output = args.output or args.source.with_suffix(".html")
    try:
        if output.resolve() == args.source.resolve():
            raise ValueError("Choose a different output file.")
        output.write_text(render(json.loads(args.source.read_bytes()), args.source.parent), encoding="utf-8")
        print(output)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.error(str(error))
