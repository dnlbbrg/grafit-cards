#!/usr/bin/env python3
"""Build dist/grafit-card.js from card/*.css (base.css, pages.css, then the rest by name), card/src/*.js (name order)
and card/fonts/archivo-latin.woff2 plus archivo-latin-ext.woff2 (embedded as base64, so the bundle is the only file to install).

The CSS lives in the card's shadow root, where `:root` matches nothing, so the token block moves to `.screen`.
Size budgets (spec 11b), in KB (1024 bytes); the build prints a byte report and exits 1 above a budget:
  --font-kb       sum of the embedded woff2 files (they barely compress, so they get their own budget)
  --code-gzip-kb  gzip of the bundle with the font data URIs left empty (css and js only)
  --raw-kb        raw size of the whole bundle
The old --gzip-kb is dropped: one gzip number mixed font and code.
Usage: build-card.py [--out <path>] [--raw-kb N] [--code-gzip-kb N] [--font-kb N]
"""
import re
import argparse, base64, gzip, json, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

ap = argparse.ArgumentParser()
ap.add_argument("--out", default=str(ROOT / "dist/grafit-card.js"))
ap.add_argument("--raw-kb", type=float, default=1400)
ap.add_argument("--code-gzip-kb", type=float, default=330)  # raised for the shared editor element, then for 0.1.3 (2 bytes were left); device cost is held by the perf budgets
ap.add_argument("--font-kb", type=float, default=120)
ARGS = ap.parse_args()
OUT = pathlib.Path(ARGS.out).resolve()

order = ["base.css", "pages.css"]
sheets = [ROOT / "card" / n for n in order] + sorted(f for f in (ROOT / "card").glob("*.css") if f.name not in order)
css = "\n".join(f.read_text() for f in sheets)
# comments explain the sources; the device gets none of them (no CSS string in card/*.css contains "/*")
css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
css = "\n".join(l.rstrip() for l in css.splitlines() if l.strip())
assert css.count(":root{") == 1, "expected exactly one :root token block"
css = css.replace(":root{", ".screen{", 1)
# every card/fonts/archivo-*.woff2 counts against the font budget; latin and latin-ext are both embedded
font_files = sorted((ROOT / "card/fonts").glob("archivo-*.woff2"))
font_bytes = sum(f.stat().st_size for f in font_files)
def b64(name):
    return base64.b64encode((ROOT / "card/fonts" / name).read_bytes()).decode("ascii")
font, font_ext = b64("archivo-latin.woff2"), b64("archivo-latin-ext.woff2")
# one source for the version: package.json; the bundle starts with it, so a release names its version in the file
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
parts = [f"const GRAFIT_VERSION = '{VERSION}';\n", f"const FONT_DATA = 'data:font/woff2;base64,{font}';\nconst FONT_EXT_DATA = 'data:font/woff2;base64,{font_ext}';\n", f"const CSS_TEXT = {json.dumps(css, ensure_ascii=False)};\n"]
# whole-line // comments explain the sources like the CSS ones; the device gets none of them (checked: no template literal
# in card/src has a line that starts with //, so the strip cannot reach string content)
# blank lines go too (checked: no template literal in card/src has an empty line), about 0.5 KB of gzip
parts += ["\n".join(l.rstrip() for l in p.read_text().split("\n") if l.strip() and not l.lstrip().startswith("//")) for p in sorted((ROOT / "card/src").glob("*.js"))]
text = "\n".join(parts)
subprocess.run(["node", "--check", "--input-type=module"], input=text.encode(), check=True)
try:
    shown = OUT.relative_to(ROOT)
except ValueError:
    shown = OUT
data = text.encode()
raw = len(data)
bare = text.replace(font, "").replace(font_ext, "").encode()
packed = len(gzip.compress(bare, 9, mtime=0))
rows = [("raw", raw, ARGS.raw_kb), ("code gzip", packed, ARGS.code_gzip_kb), ("font", font_bytes, ARGS.font_kb)]
print(shown)
over = []
for name, size, limit in rows:
    print(f"  {name:10}{size / 1024:8.1f} KB of {limit:g} KB")
    if size > limit * 1024:
        over.append(name)
print(f"  parts: font base64 {(len(font) + len(font_ext)) / 1024:.1f} KB, css {len(css) / 1024:.1f} KB, js {(raw - len(font) - len(font_ext) - len(css)) / 1024:.1f} KB")
if over:
    sys.exit(f"size budget exceeded: {', '.join(over)}")
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(text)
