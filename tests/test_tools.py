import base64
from html.parser import HTMLParser
import io
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

from scripts.light import place
from scripts.page import render

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / "examples/demo"


class LightTests(unittest.TestCase):
    def test_default_and_right(self):
        for side, sign in (("left", -1), ("right", 1)):
            p = place((6, 4), (6, 9), 12, 10, side)
            self.assertAlmostEqual(p["at"]["x"], 6 + sign * math.sqrt(8))
            self.assertAlmostEqual(p["at"]["z"], 4 + math.sqrt(8))
            self.assertAlmostEqual(p["distance"], 4)
            self.assertEqual((p["angle"], p["height"], p["tilt"]), (45, 6, 27))

    def test_wall_and_small_room(self):
        p = place((1, 3), (1, 8), 10, 10)
        self.assertEqual(p["side"], "right")
        p = place((1, 1), (1, 2), 2, 2)
        self.assertEqual(p["at"], {"x": .3, "z": 1.7})

    def test_window(self):
        p = place((6, 5), (6, 9), 12, 12, window=(6, 12))
        self.assertEqual(p["at"], {"x": 6, "z": 12})
        self.assertEqual(p["angle"], 35)
        self.assertAlmostEqual(math.dist((6, 5), tuple(p["camera"].values())), 4)
        p = place((6, 6), (6, 9), 12, 12, window=(0, 12))
        self.assertEqual(p["camera"], {"x": 6, "z": 9})
        with self.assertRaises(ValueError):
            place((6, 6), (6, 9), 12, 12, window=(-1, 12))


class ThingsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name) / "things.json"

    def cli(self, *args, ok=True):
        result = subprocess.run([sys.executable, "-B", ROOT / "scripts/things.py", *args],
                                cwd=self.file.parent, capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result.stdout

    def test_add_move_backup(self):
        key = self.cli("add", "Lamp", "--kind", "light", "--room", "Hall").strip()
        self.assertEqual(key, "lamp")
        old = self.file.read_bytes()
        self.cli("move", key, "Study")
        self.assertEqual(self.file.with_suffix(".json.bak").read_bytes(), old)
        self.assertEqual(json.loads(self.file.read_bytes())[0]["room"], "Study")
        self.cli("set", key, "--no-movable", "--verdict", "love")
        row = json.loads(self.cli("list", "--kind", "light", "--room", "Study", "--verdict", "love"))
        self.assertFalse(row["movable"])
        self.assertIn("Lamp", self.cli("export"))

    def test_no_overwrite_and_bad_kind(self):
        self.cli("add", "Lamp", "--id", "a")
        old = self.file.read_bytes()
        self.cli("add", "Book", "--id", "a", ok=False)
        self.cli("add", "Book", "--kind", "paper", ok=False)
        self.assertEqual(self.file.read_bytes(), old)
        self.cli("add", "lamp", "--photo", "missing.jpg")
        self.assertEqual(len(self.cli("find", "LAMP").splitlines()), 2)
        check = self.cli("check")
        self.assertIn("Missing photo", check)
        self.assertIn("Same name", check)


class Sources(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ("src", "href", "srcset"):
                self.urls.append((tag, value))


class PageTests(unittest.TestCase):
    def test_empty(self):
        html = render({"sets": [{}]}, ROOT)
        for word in ("None", "<section>", "<img", "<svg", "<h1>", "Shopping list"):
            self.assertNotIn(word, html)

    def test_escape_and_links(self):
        bad = '"><script>alert(1)</script>'
        html = render({"title": bad, "look": {"url": "javascript:alert(1)"},
                       "sets": [{"steps": [{"detail": bad}], "buy": [
                           {"name": bad, "link": "//example.org"},
                           {"name": "Lamp", "link": "https://example.org/?x=1&y=2"}]}]}, ROOT)
        self.assertNotIn(bad, html)
        self.assertIn("&lt;script&gt;", html)
        self.assertNotIn("javascript:", html)
        parser = Sources()
        parser.feed(html)
        self.assertEqual(parser.urls, [("a", "https://example.org/?x=1&y=2")])
        self.assertNotIn("url(", html)
        self.assertNotIn("fetch(", html)

    def test_demo(self):
        try:
            from PIL import Image
        except ImportError:
            if not (shutil.which("magick") or shutil.which("sips")):
                self.skipTest("Install Pillow, magick or sips for pictures.")
            Image = None
        html = render(json.loads((DEMO / "set.json").read_bytes()), DEMO)
        parser = Sources()
        parser.feed(html)
        self.assertEqual(len(parser.urls), 2)
        for tag, url in parser.urls:
            self.assertEqual(tag, "img")
            self.assertTrue(url.startswith("data:image/jpeg;base64,"))
            data = base64.b64decode(url.split(",")[1])
            self.assertTrue(data.startswith(b"\xff\xd8"))
            if Image:
                with Image.open(io.BytesIO(data)) as image:
                    self.assertEqual(max(image.size), 1400)
                    self.assertFalse(image.getexif())
        for part in ('type="range"', 'role="img"', "<path", "localStorage", "You said you have it"):
            self.assertIn(part, html)
        self.assertFalse("http://" in html or "https://" in html)

    def test_phone_picture(self):
        kitchen = ROOT / "examples" / "kitchen"
        data = json.loads((kitchen / "set.json").read_bytes())
        html = render(data, kitchen)
        self.assertEqual(html.count("How it looks when you post it."), 3)
        self.assertIn("What the phone records: " + data["sets"][0]["name"], html)
        for scene in data["sets"]:
            scene["shot"] = "not-there.jpg"
        self.assertNotIn("How it looks when you post it.", render(data, kitchen))

    def test_page_with_nothing_installed(self):
        """Plain Python, no picture tool: the page still has its pictures, and none of their notes."""
        from scripts import page
        kitchen = ROOT / "examples" / "kitchen"
        real = (kitchen / "shot-1.jpg").read_bytes()
        note = b"\xff\xe1\x00\x10Exif GPS SECRET"[:18]
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            # A note in front, and a second picture with its own note behind, the way phones save them.
            (root / "a.jpg").write_bytes(real[:2] + note + real[2:] + real[:2] + note + real[2:])
            (root / "b.heic").write_bytes(b"something else")
            with mock.patch.dict(sys.modules, {"PIL": None}), mock.patch.object(page.shutil, "which", return_value=None):
                html = page.picture(root, "a.jpg", "Room")
                with mock.patch("sys.stderr", new_callable=io.StringIO) as said:
                    self.assertEqual(page.picture(root, "b.heic", "Room"), "")
                self.assertIn("b.heic: LEFT OUT", said.getvalue())
                self.assertIn("data:image/png", page.picture(ROOT / "examples" / "demo", "after.png", "After"))
        data = base64.b64decode(html.split("base64,")[1].split('"')[0])
        self.assertNotIn(b"Exif", data)
        self.assertEqual(data.count(b"\xff\xd9"), 1)
        self.assertAlmostEqual(len(data), len(real), delta=200)


if __name__ == "__main__":
    unittest.main()
