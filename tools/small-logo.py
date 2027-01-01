"""Writes static/brand/logo-small.svg and puts the same drawing into the header of index.html: the logo with its outline drawn in straight steps of less than a third of a screen point, for the header, where it is 118 to 148 px wide.
Large places (foot, gift certificate) keep logo.svg. Usage: small-logo.py [greatest distance from the real outline, in units of the 1160 wide drawing]"""
import gzip
import re
import sys
from pathlib import Path

BRAND = Path(__file__).resolve().parent.parent / "static" / "brand"
FAR = float((sys.argv[1:] + ["0.6"])[0])


def rings(d):
    """every closed outline as a list of points, curves cut into short pieces"""
    t, i, out, x, y, c = re.findall(r"[A-Za-z]|-?\d*\.?\d+", d), 0, [], 0.0, 0.0, ""
    while i < len(t):
        if t[i].isalpha():
            c = t[i]
            i += 1
        if c in "Zz":
            continue
        n = {"M": 2, "L": 2, "C": 6, "h": 1, "v": 1, "H": 1, "V": 1}[c]
        p = [float(v) for v in t[i : i + n]]
        i += n
        if c == "M":
            out.append([(p[0], p[1])])
        elif c == "L":
            out[-1].append((p[0], p[1]))
        elif c in "hHvV":
            out[-1].append((x + p[0] if c == "h" else p[0] if c == "H" else x, y + p[0] if c == "v" else p[0] if c == "V" else y))
        else:
            for k in range(1, 9):
                u = k / 8
                w = ((1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u**3)
                out[-1].append((w[0] * x + w[1] * p[0] + w[2] * p[2] + w[3] * p[4], w[0] * y + w[1] * p[1] + w[2] * p[3] + w[3] * p[5]))
        x, y = out[-1][-1]
    return out


def fewer(p):
    """Douglas and Peucker: leave out every point that lies closer than FAR to the line between its neighbours"""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    dx, dy = bx - ax, by - ay
    length = (dx * dx + dy * dy) ** 0.5
    far, at = max((abs((q[0] - ax) * dy - (q[1] - ay) * dx) / length if length else ((q[0] - ax) ** 2 + (q[1] - ay) ** 2) ** 0.5, k) for k, q in enumerate(p[1:-1], 1))
    return [p[0], p[-1]] if far < FAR else fewer(p[: at + 1])[:-1] + fewer(p[at:])


def write(d):
    out = []
    x = y = 0
    for r in rings(d):
        points = [(round(a), round(b)) for a, b in fewer(r)]
        if points[0] == points[-1]:
            points.pop()
        steps = []
        for k, (a, b) in enumerate(points):
            steps.append(("m" if k == 0 else "", a - x, b - y))
            x, y = a, b
        out.append("m" + "".join((("" if k == 0 or dx < 0 else " ") + str(dx) + ("" if dy < 0 else " ") + str(dy)) for k, (_, dx, dy) in enumerate(steps)) + "z")
        x, y = points[0]
    return "".join(out)


text = (BRAND / "logo.svg").read_text(encoding="utf-8")
paths = "".join(f'<path{" fill-rule=" + chr(34) + "evenodd" + chr(34) if "evenodd" in rule else ""} d="{write(d)}"/>' for rule, d in re.findall(r'<path ([^>]*?) d="([^"]*)"', text))
small = f'<circle cx="866" cy="77" r="68" fill="#ffd08a"/>{paths}'
(BRAND / "logo-small.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1160 424" fill="#e6f2f8">{small}</svg>\n', encoding="utf-8", newline="\n")
index = BRAND.parent / "index.html"  # and straight into the header, so that it is there with the first picture
page = index.read_text(encoding="utf-8")
new = re.sub(r'(class="mark"[^>]*>\s*)<svg.*?</svg>', lambda m: m.group(1) + f'<svg viewBox="0 0 1160 424" fill="currentColor" aria-hidden="true">{small}</svg>', page, count=1, flags=re.S)
index.write_text(new, encoding="utf-8", newline="\n")
print(len(small), "bytes, zipped", len(gzip.compress(small.encode(), 9)))
