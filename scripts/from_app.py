#!/usr/bin/env python3
"""Turn a room made in the phone app into set.json, ready for page.py.

  python3 scripts/from_app.py ~/.set-builder/app/.jobs/job-... my-room/

Pictures are copied next to it. The wanted look keeps its words and link, and its picture only with --look.
"""
import argparse, json, re, shutil
from pathlib import Path


def convert(job, out, look=False):
    job, out = Path(job).expanduser(), Path(out).expanduser()
    p = json.loads((job / "project.json").read_text())
    out.mkdir(parents=True, exist_ok=True)

    def take(name):
        if not name or Path(name).name != name or not (job / name).is_file():
            return None
        shutil.copyfile(job / name, out / name)
        return name

    objects = {o["id"]: o for o in p.get("objects", [])}
    names = [w.get("name", "") for w in p.get("walls", [])][:4]
    floor = p["floors"][0]
    sets = []
    for s in p["sets"]:
        shot = p["shots"][s["id"]]
        at = {"seat": shot["aim"], "camera": shot["from"], "light": [s["light"]["x"], 0, s["light"]["z"]]}
        for spot in ("glow", "mic"):
            if (found := objects.get(f"{s['id']}-{spot}")) and found.get("at"):
                at[spot] = found["at"]
        spots = [
            {**{k: x[k] for k in ("id", "title", "big", "small", "item", "have") if x.get(k)},
             **({"x": round(at[x["id"]][0], 2), "z": round(at[x["id"]][2], 2)} if x["id"] in at else {})}
            for x in s.get("spec", [])
        ]
        buy = []
        for b in s.get("buy", []):
            prices = [int(n) for n in re.findall(r"\d+", b.get("price", ""))]
            buy.append({"name": b["name"], "why": b.get("why", ""), "link": b.get("link", ""), **(dict(zip(("low", "high"), prices)))})
        photo = p["photos"].get(str(s.get("roomPhoto", 1)), {}).get("file")
        entry = {"kicker": s.get("kicker"), "name": s["name"], "line": s.get("line"), "cost": s.get("cost"),
                 "before": take(photo), "after": take(s.get("preview")),
                 "room": {"width": floor["x"][1], "depth": floor["z"][1], "walls": dict(zip(("north", "east", "south", "west"), names))},
                 "spots": spots, "light": {"angle": s["light"]["angle"], "side": s["light"]["side"]},
                 "steps": [{"title": t["title"], "detail": t["detail"]} for t in s["steps"]], "buy": buy}
        sets.append({k: v for k, v in entry.items() if v not in (None, [], "")})
    data = {"title": p["title"], "sets": sets}
    if p.get("look"):
        wanted = {"line": p["look"].get("line"), "url": p["look"].get("url"), "image": take(p["look"].get("file")) if look else None}
        data["look"] = {k: v for k, v in wanted.items() if v}
    (out / "set.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    return data


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("job"), a.add_argument("out"), a.add_argument("--look", action="store_true", help="copy the picture of the wanted look too")
    v = a.parse_args()
    print(len(convert(v.job, v.out, v.look)["sets"]), "sets saved in", v.out)
