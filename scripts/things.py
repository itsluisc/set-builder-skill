"""Keep a list in things.json in the current project folder."""
import argparse
import json
import os
from pathlib import Path
import tempfile
import re

FILE = Path("things.json")
KINDS = "light camera mic tripod mount screen computer drive cable furniture decor book textile prop tool other".split()
VERDICTS = "love keep hate unsure".split()


def write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
            f.close()
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)


def run(command, **fields):
    old = FILE.read_bytes() if FILE.exists() else None
    rows = json.loads(old) if old is not None else []
    if not isinstance(rows, list) or not all(isinstance(r, dict) and r.get("id") and r.get("name") for r in rows):
        raise ValueError("Expected a list of things with names and ids.")
    by_id = {r["id"]: r for r in rows}
    if len(by_id) != len(rows):
        raise ValueError("Two things share an id. Give each a different id.")
    if command in ("add", "move", "set"):
        key = fields.pop("id", None)
        if command == "add":
            if key is None:
                base = re.sub(r"[\W_]+", "-", fields["name"].casefold()).strip("-") or "thing"
                key = base
                n = 1
                while key in by_id:
                    n += 1
                    key = f"{base}-{n}"
            if key in by_id or not key.strip():
                raise ValueError("Choose a new id.")
            row = dict(id=key, kind="other", room="", photo="", note="",
                       verdict="unsure", movable=True, uses=[])
            rows.append(row)
        else:
            if key not in by_id:
                raise ValueError("No thing has that id.")
            row = by_id[key]
        row.update(fields)
        if not row["name"].strip():
            raise ValueError("Give the thing a name.")
        data = (json.dumps(rows, ensure_ascii=False, indent=2) + "\n").encode()
        if old is not None:
            write(FILE.with_suffix(".json.bak"), old)
        write(FILE, data)
        print(key)
    elif command == "check":
        seen = {}
        for r in rows:
            name = r["name"].strip().casefold()
            if name in seen:
                print(f"Same name: {seen[name]} and {r['id']} ({r['name']})")
            seen[name] = r["id"]
            if r.get("photo") and not Path(r["photo"]).is_file():
                print(f"Missing photo: {r['id']} ({r['photo']})")
    elif command == "export":
        for r in rows:
            info = [r.get(k) for k in ("name", "kind", "room", "verdict", "note")]
            if not r.get("movable", True):
                info.append("leave in place")
            print("- " + ", ".join(filter(None, info)))
    else:
        words = fields.pop("words", [])
        for r in rows:
            text = " ".join(map(str, r.values())).casefold()
            if all(r.get(k) == v for k, v in fields.items()) and all(w.casefold() in text for w in words):
                print(json.dumps(r, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for cmd in ("add", "set", "list"):
        p = commands.add_parser(cmd, argument_default=argparse.SUPPRESS)
        p.add_argument("--kind", choices=KINDS)
        p.add_argument("--room")
        p.add_argument("--verdict", choices=VERDICTS)
        if cmd != "list":
            p.add_argument("name" if cmd == "add" else "id")
            p.add_argument("--id" if cmd == "add" else "--name")
            p.add_argument("--photo")
            p.add_argument("--note")
            p.add_argument("--uses", nargs="*")
            p.add_argument("--movable", action=argparse.BooleanOptionalAction)
    move = commands.add_parser("move")
    move.add_argument("id")
    move.add_argument("room")
    commands.add_parser("find").add_argument("words", nargs="+")
    commands.add_parser("check")
    commands.add_parser("export")
    try:
        run(**vars(parser.parse_args()))
    except (ValueError, OSError) as error:
        parser.error(str(error))
