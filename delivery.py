"""How the public page and its files reach the browser: small, packed, and never asked for twice. Used by app.py.

Nothing here has to be built beforehand. Every file is read from static/ when it is first asked for and again whenever it has changed;
the packed result stays in memory. So an edit in static/ shows up with the next reload, and nobody can forget a build step.

  page(config, weekends)   index.html with first.css, first.js and the open days in it, so that the first picture needs nothing else
  file_bytes(path)         a file as it is sent: scripts and style sheets without their comments
  packed(path)             the same, zipped; None when zipping would not make it smaller
  stamp(path)              a short name for the present content. An address that carries it (?v=...) may be kept for a year
"""
import gzip
import hashlib
import json
import re
import threading
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

STATIC_DIR = Path(__file__).resolve().parent / "static"
TEXT = {".html", ".css", ".js", ".svg", ".json"}

_kept: Dict[Tuple[str, str], Tuple[Any, Any]] = {}
_lock = threading.Lock()


def _keep(kind: str, path: Path, make: Callable[[], Any]) -> Any:
    """make() once for each state of the file."""
    st = path.stat()
    key, mark = (kind, str(path)), (st.st_mtime_ns, st.st_size)
    got = _kept.get(key)
    if got and got[0] == mark:
        return got[1]
    value = make()
    with _lock:
        _kept[key] = (mark, value)
    return value


# ---------- smaller text ----------

_QUOTED = r'"(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\'|url\((?!["\'])[^)]*\)'
_CSS = re.compile(rf"({_QUOTED})|/\*.*?\*/|\s+", re.S)


def small_css(text: str) -> str:
    """Without comments and without spaces that mean nothing. Strings and addresses stay as they are."""
    out = _CSS.sub(lambda m: m.group(1) or ("" if m.group(0).startswith("/*") else " "), text)
    parts = re.split(f"({_QUOTED})", out)
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(r" {2,}", " ", re.sub(r" ?([{};,]) ?", r"\1", parts[i])).replace(";}", "}")
    return "".join(parts).strip()


_WORD = re.compile(r"[A-Za-z0-9_$]")
_BEFORE_REGEX = re.compile(r"(?:^|[^A-Za-z0-9_$.])(?:return|typeof|case|in|of|delete|void|do|else|instanceof|new|throw|yield|await)$")


def small_js(text: str) -> str:
    """Without comments and without the spaces at the start of the lines. Nothing else is touched: no names, no line ends, no text in quotes."""
    out: List[str] = []
    i, n = 0, len(text)
    outer: List[int] = []  # for each open ${ how many braces were open around it
    depth = 0

    def quote(j: int) -> int:
        q = text[j]
        j += 1
        while text[j] != q:
            j += 2 if text[j] == "\\" else 1
        return j + 1

    def template(j: int) -> int:
        """from just after ` or } to just after the closing ` or the next ${"""
        nonlocal depth
        while True:
            if text[j] == "\\":
                j += 2
            elif text[j] == "`":
                return j + 1
            elif text.startswith("${", j):
                outer.append(depth)
                depth = 0
                return j + 2
            else:
                j += 1

    def regex(j: int) -> int:
        j, group = j + 1, False
        while group or text[j] != "/":
            if text[j] == "\\":
                j += 1
            elif text[j] == "[":
                group = True
            elif text[j] == "]":
                group = False
            j += 1
        return j + 1

    while i < n:
        c = text[i]
        if c in " \t\r":
            j = i + 1
            while j < n and text[j] in " \t\r":
                j += 1
            if out and out[-1] != "\n" and not (j < n and text[j] == "\n"):
                out.append(" ")
            i = j
            continue
        if c == "\n":
            while out and out[-1] == " ":
                out.pop()
            if out and out[-1] != "\n":
                out.append("\n")
            i += 1
            continue
        if text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        if text.startswith("/*", i):
            j = text.index("*/", i) + 2
            if out and out[-1] not in " \n":
                out.append("\n" if "\n" in text[i:j] else " ")
            i = j
            continue
        if c in "\"'":
            j = quote(i)
        elif c == "`":
            j = template(i + 1)
        elif c == "}" and outer and depth == 0:
            depth = outer.pop()
            j = template(i + 1)
        elif c == "/":
            before = "".join(out[-4:]).rstrip()
            j = regex(i) if not before or before[-1] in "(,=:[!&|?{};+-*%<>~^" or _BEFORE_REGEX.search(before) else i + 1
        else:
            depth += (c == "{") - (c == "}")
            j = i + 1
            while _WORD.match(c) and j < n and _WORD.match(text[j]):
                j += 1
        out.append(text[i:j])
        i = j
    return "".join(out)


def file_bytes(path: Path) -> bytes:
    """What is sent for this file."""
    shrink = {".css": small_css, ".js": small_js}.get(path.suffix.lower())
    if not shrink:
        return path.read_bytes()

    def make() -> bytes:
        raw = path.read_bytes()
        try:
            return shrink(raw.decode("utf-8")).encode("utf-8")
        except (ValueError, IndexError):  # something in it that was not understood: then as it is
            return raw

    return _keep("small", path, make)


def packed(path: Path) -> Optional[bytes]:
    def make() -> Optional[bytes]:
        raw = file_bytes(path)
        got = gzip.compress(raw, 9, mtime=0)
        return got if len(got) < len(raw) else None

    return _keep("packed", path, make)


def stamp(path: Path) -> str:
    return _keep("stamp", path, lambda: hashlib.sha256(file_bytes(path)).hexdigest()[:8])


def warm_up() -> None:
    """Everything once when the server starts, so that no visitor waits for it."""
    for path in STATIC_DIR.rglob("*"):
        if path.suffix.lower() in TEXT and path.is_file():
            try:
                packed(path)
                stamp(path)
            except OSError:
                pass


# ---------- the page ----------

_DAY = ("date", "day_name", "open_count", "total_slots")
_SLOT = ("id", "label", "available", "state")
_page: Dict[str, Tuple[bytes, bytes, str]] = {}


def page(config: Dict[str, Any], weekends: List[Dict[str, Any]]) -> Tuple[bytes, bytes, str]:
    """The public page as (plain, zipped, name for this state of it). Of the days only what a visitor sees goes in, nothing about who has booked."""
    days = [{**{k: d[k] for k in _DAY}, "slots": [{k: s[k] for k in _SLOT} for s in d["slots"]]} for d in weekends]
    index, css, js = (STATIC_DIR / n for n in ("index.html", "first.css", "first.js"))
    rest = stamp(STATIC_DIR / "booking.css")
    versions = {"booking.css": rest, **{p.name: stamp(p) for p in sorted(STATIC_DIR.glob("*.js")) if p.name not in ("admin.js", "first.js")}}
    fonts = {p.name: stamp(p) for p in sorted((STATIC_DIR / "fonts").glob("*.woff2"))}
    now = json.dumps({"versions": versions, "config": config, "weekends": days}, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    mark = hashlib.sha256("\n".join([now, stamp(index), stamp(css), stamp(js), *fonts.values()]).encode("utf-8")).hexdigest()[:16]
    got = _page.get(mark)
    if got:
        return got
    html = re.sub(r"\n\s+", "\n", re.sub(r"<!--.*?-->", "", index.read_text(encoding="utf-8"), flags=re.S))
    html = html.replace('<link rel="stylesheet" href="/static/first.css" />', "<style>" + file_bytes(css).decode("utf-8") + "</style>", 1)
    html = html.replace('<script src="/static/first.js"></script>', f"<script>{file_bytes(js).decode('utf-8')}</script>", 1)
    html = html.replace('<script type="application/json" id="now"></script>', f'<script type="application/json" id="now">{now}</script>', 1)
    html = html.replace("/static/booking.css", "/static/booking.css?v=" + rest)
    for font, name in fonts.items():
        html = html.replace("/static/fonts/" + font, f"/static/fonts/{font}?v={name}")
    raw = html.encode("utf-8")
    got = (raw, gzip.compress(raw, 9, mtime=0), mark)
    with _lock:
        while len(_page) > 7:
            _page.pop(next(iter(_page)))
        _page[mark] = got
    return got
