"""Makes static/fonts/harbor-sans.woff2 and harbor-sans-more.woff2 out of Mona Sans.

  python tools/font/cut.py MonaSans.ttf [folder]     needs fontTools, and either the brotli module or node

Source: MonaSans[wdth,wght].ttf, version 2.000, from https://github.com/google/fonts/tree/main/ofl/monasans
        sha256 is checked below. Free under the SIL Open Font License 1.1 (static/fonts/OFL.txt, has to stay beside the files).
The license reserves the name "Mona" for the original. A cut version may be used and passed on, but not under that name: ours is "Harbor Sans".

What is cut: weights 200-900 to 400-700, widths 75-125 to 100-120 (all that the page uses), features nobody switches on, and the characters are split in two:
  harbor-sans        English and the signs the page uses. Every visitor loads it
  harbor-sans-more   letters with accents and so on. The browser loads it by itself when one of them is on the page, in a name for example (first.css)
What is added: U+2010 and U+2011. The original has no hyphen that keeps a line together, so the ones in F-150 and 3-Row came from Arial.
The outlines, the widths of the letters and the kerning are those of the original.
"""
import hashlib
import io
import subprocess
import sys
import tempfile
import types
from pathlib import Path

try:
    import brotli  # noqa: F401
except ImportError:  # node has the same packer built in
    JS = ("const z=require('zlib'),f=require('fs'),[a,b]=process.argv.slice(1),d=f.readFileSync(a),c=z.constants;f.writeFileSync(b,z.brotliCompressSync(d,{params:"
          "{[c.BROTLI_PARAM_QUALITY]:11,[c.BROTLI_PARAM_LGWIN]:22,[c.BROTLI_PARAM_MODE]:c.BROTLI_MODE_FONT,[c.BROTLI_PARAM_SIZE_HINT]:d.length}}))")

    def _compress(data, **_):
        with tempfile.TemporaryDirectory() as t:
            a, b = Path(t, "a"), Path(t, "b")
            a.write_bytes(bytes(data))
            subprocess.run(["node", "-e", JS, str(a), str(b)], check=True)
            return b.read_bytes()

    sys.modules["brotli"] = types.SimpleNamespace(MODE_FONT=2, MODE_GENERIC=0, MODE_TEXT=1, compress=_compress, error=RuntimeError)

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SHA256 = "fd6e79634b5ae804a45aac7e2e3c2a325b41291fba59034f4732b0135b8475b3"
WEIGHTS, WIDTHS = (400, 700), (100, 120)
ENGLISH = set(range(0x20, 0x7F)) | {0xA0}
SIGNS = {0xA9, 0xAE, 0xB0, 0xB7, 0xD7, 0x2010, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212}
FEATURES = ["kern", "mark", "mkmk", "ccmp", "liga", "calt", "rlig", "clig", "locl", "tnum"]


def again(font):
    """Saved and opened once more, so that every table is whole again."""
    b = io.BytesIO()
    font.save(b)
    b.seek(0)
    return TTFont(b)


def cut(source, chars, name):
    f = TTFont(source)
    rights = f["name"].getDebugName(0)
    f = again(instancer.instantiateVariableFont(f, {"wght": WEIGHTS, "wdth": WIDTHS}))
    for table in f["cmap"].tables:
        if table.isUnicode():
            for hyphen in (0x2010, 0x2011):
                table.cmap.setdefault(hyphen, table.cmap[0x2D])
    o = subset.Options()
    o.layout_features, o.hinting, o.notdef_outline, o.glyph_names = FEATURES, True, True, False
    s = subset.Subsetter(o)
    s.populate(unicodes=chars)
    s.subset(f)
    n, short = f["name"], name.replace(" ", "")
    n.names = []
    for i, text in {
        0: rights, 1: name, 2: "Regular", 3: f"2.000;{short}-Regular", 4: name, 5: "Version 2.000", 6: f"{short}-Regular",
        10: "Cut for the website of Gloss Harbor Detail Co.: fewer characters, weights and widths than the original. The letters are unchanged.",
        13: "This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org",
        14: "https://openfontlicense.org",
    }.items():
        n.setName(text, i, 3, 1, 0x409)
    if "STAT" in f:
        del f["STAT"]  # only for the font menus of programs
    f["fvar"].instances = []
    for axis in f["fvar"].axes:
        axis.axisNameID = n.addMultilingualName({"en": {"wght": "Weight", "wdth": "Width"}[axis.axisTag]}, ttFont=f, mac=False)
    f = again(f)
    f.flavor = "woff2"
    return f


def ranges(chars):
    """As in CSS: U+20-7E,U+A0"""
    out = []
    for c in sorted(chars):
        if out and out[-1][1] == c - 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return ",".join(f"U+{a:X}" + (f"-{b:X}" if b > a else "") for a, b in out)


if __name__ == "__main__":
    source = Path(sys.argv[1])
    folder = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[2] / "static" / "fonts"
    if hashlib.sha256(source.read_bytes()).hexdigest() != SHA256:
        sys.exit("This is not the Mona Sans 2.000 that the page was measured with.")
    have = set(TTFont(source).getBestCmap()) | {0x2010, 0x2011}
    first = (ENGLISH | SIGNS) & have
    for chars, name, file in ((first, "Harbor Sans", "harbor-sans"), (have - first, "Harbor Sans More", "harbor-sans-more")):
        cut(source, chars, name).save(folder / f"{file}.woff2")
        print(file, (folder / f"{file}.woff2").stat().st_size, "bytes", len(chars), "characters", ranges(chars))
