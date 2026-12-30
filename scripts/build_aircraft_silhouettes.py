#!/usr/bin/env python3
"""Turn pinned top-view aircraft drawings into the compact shapes the map draws.

Development requirement: shapely (requirements-aircraft-icons.txt). The downloads are pinned and
SHA-256 checked; the application itself never fetches them.

Usage:
    python3 scripts/build_aircraft_silhouettes.py            # download what is missing, then write
    python3 scripts/build_aircraft_silhouettes.py --check    # fail when the written files are stale
"""
import argparse
import hashlib
import json
import math
import re
import subprocess
import xml.etree.ElementTree as ElementTree
from pathlib import Path
from urllib.parse import quote

from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/aircraft-silhouettes"
PUBLIC = ROOT / "public/aircraft-silhouettes"
#: Edge of the square every shape is drawn in. Whole numbers on this grid keep the paths short.
BOX = 400
MARGIN = 8
SVG = "{http://www.w3.org/2000/svg}"
TOKEN = re.compile(r"[MmLlHhVvCcZz]|-?\d*\.?\d+(?:e-?\d+)?")
ARGUMENTS = {"m": 2, "l": 2, "h": 1, "v": 1, "c": 6}


def fetch(source, record, cache, offline, name=None):
    path = cache / (name or Path(record["file"]).name)
    if not path.exists():
        if offline:
            raise FileNotFoundError(f"Missing cached source: {path}")
        path.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://raw.githubusercontent.com/{source['repository']}/{source['revision']}/{quote(record['file'])}"
        subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error", "--retry", "2", url, "-o", str(path)], check=True)
    payload = path.read_bytes()
    if hashlib.sha256(payload).hexdigest() != record["sha256"]:
        raise ValueError(f"Source checksum mismatch: {path}")
    return payload


def lines_of(data):
    """The subpaths of an SVG path as (closed, points), with curves flattened."""
    tokens, position, start, index, command = TOKEN.findall(data), (0.0, 0.0), (0.0, 0.0), 0, "M"
    paths = []
    while index < len(tokens):
        if tokens[index].isalpha():
            command = tokens[index]
            index += 1
        if command in "Zz":
            if paths:
                paths[-1][0] = True
            position = start
            command = "L"
            continue
        kind, relative = command.lower(), command.islower()
        values = [float(token) for token in tokens[index:index + ARGUMENTS[kind]]]
        index += ARGUMENTS[kind]
        x, y = position
        base_x, base_y = (x, y) if relative else (0.0, 0.0)
        if kind == "m":
            position = start = (base_x + values[0], base_y + values[1])
            paths.append([False, [position]])
            command = "l" if relative else "L"
            continue
        if not paths or paths[-1][0]:
            paths.append([False, [position]])
        if kind == "l":
            points = [(base_x + values[0], base_y + values[1])]
        elif kind == "h":
            points = [(base_x + values[0], y)]
        elif kind == "v":
            points = [(x, base_y + values[0])]
        else:
            a, b, c = ((base_x + values[i], base_y + values[i + 1]) for i in (0, 2, 4))
            points = []
            for step in range(1, 9):
                t, u = step / 8, 1 - step / 8
                points.append(tuple(u**3 * p + 3 * u * u * t * q + 3 * u * t * t * r + t**3 * s
                                    for p, q, r, s in zip((x, y), a, b, c)))
        paths[-1][1] += points
        position = points[-1]
    return paths


def drawing(payload):
    """The outline polygon and the detail lines of one upstream drawing, nose up, in metres."""
    root = ElementTree.fromstring(payload)
    layers = []
    def walk(node, offset):
        for child in node:
            move = re.match(r"translate\(([-\d.]+),([-\d.]+)\)", child.get("transform") or "")
            if child.get("transform") and not move:
                raise ValueError(f"Unsupported transform: {child.get('transform')}")
            at = (offset[0] + float(move[1]), offset[1] + float(move[2])) if move else offset
            if child.tag == f"{SVG}g":
                walk(child, at)
            elif child.tag == f"{SVG}path":
                layers.append([(closed, [(x + at[0], y + at[1]) for x, y in points]) for closed, points in lines_of(child.get("d"))])
    walk(root, (0.0, 0.0))
    rings = [points for closed, points in layers[0] if closed]
    # An outline drawn in several open strokes is one ring: join them end to end.
    strokes = [points for closed, points in layers[0] if not closed and len(points) > 2]
    if strokes:
        rings.append([point for points in strokes for point in points])
    outline = unary_union([Polygon(points).buffer(0) for points in rings if len(points) > 2])
    details = [LineString(points + points[:1] if closed else points) for layer in layers[1:] for closed, points in layer if len(points) > 1]
    return outline, details


def parts(shape):
    return list(shape.geoms) if hasattr(shape, "geoms") else [shape]


def split_rotor(outline):
    """Separate the main rotor blades of a helicopter from its body: (body, hub, blade ends)."""
    left, top, right, bottom = outline.bounds
    size = max(right - left, bottom - top)
    centre = (left + right) / 2
    # Blades are the long thin parts that a narrow opening removes, except the tail boom.
    thin = outline.difference(outline.buffer(-size * .026).buffer(size * .03))
    blades = []
    for piece in parts(thin):
        corners = list(piece.minimum_rotated_rectangle.exterior.coords) if piece.area else []
        if len(corners) < 4:
            continue
        sides = sorted((LineString(corners[i:i + 2]) for i in (0, 1)), key=lambda side: side.length)
        (ax, ay), (bx, by) = sides[1].coords
        tilt = abs(math.degrees(math.atan2(bx - ax, by - ay))) % 180
        upright = min(tilt, 180 - tilt) < 5
        if sides[1].length < size * .17 or (upright and piece.centroid.y > (top + bottom) / 2):
            continue
        blades.append((piece, sides[1]))
    if not blades:
        return outline, None, []
    # The hub is where the blade axes cross, held near the fuselage line.
    weights = [[.02, 0, .02 * centre], [0, 0, 0]]
    for _, axis in blades:
        (ax, ay), (bx, by) = axis.coords
        nx, ny = (by - ay) / axis.length, (ax - bx) / axis.length
        reach = nx * ax + ny * ay
        for row, n in zip(weights, (nx, ny)):
            row[0] += n * nx
            row[1] += n * ny
            row[2] += n * reach
    (a, b, e), (c, d, f) = weights
    det = a * d - b * c
    hub = ((e * d - b * f) / det, (a * f - e * c) / det)
    ends = [max(piece.exterior.coords, key=lambda p: Point(p).distance(Point(hub))) for piece, _ in blades]
    body = outline
    for piece, _ in blades:
        body = body.difference(piece.buffer(size * .004))
    return max(parts(body), key=lambda part: part.area), hub, ends


def compact(points, closed):
    """Whole-number path data with relative segments."""
    grid = [(round(x), round(y)) for x, y in points]
    if closed and grid[0] == grid[-1]:
        grid.pop()
    out, (x, y) = f"M{grid[0][0]} {grid[0][1]}", grid[0]
    letter = ""
    for nx, ny in grid[1:]:
        dx, dy = nx - x, ny - y
        if not dx and not dy:
            continue
        if letter != "l":
            out += "l"
            pair = f"{dx}"
        else:
            pair = f"{dx}" if dx < 0 else f" {dx}"
        out += pair + (f"{dy}" if dy < 0 else f" {dy}")
        letter, x, y = "l", nx, ny
    return "" if len(grid) < 2 else out + ("z" if closed else "")


def build_shape(payload, record):
    outline, details = drawing(payload)
    hub, ends = None, []
    left, top, right, bottom = outline.bounds
    if record.get("rotor"):
        if record["file"].endswith("EC35.svg"):
            # This drawing keeps its four blades in the detail layer, on top of a bare body.
            hub, reach = ((left + right) / 2, top + (bottom - top) * .32), 5.1
            ends = [(hub[0] + reach * math.sin(math.radians(a)), hub[1] - reach * math.cos(math.radians(a))) for a in (52, 142, 232, 322)]
        else:
            outline, hub, ends = split_rotor(outline)
            left, top, right, bottom = outline.bounds
    if ends:
        reach = max(Point(end).distance(Point(hub)) for end in ends)
        left, right = min(left, hub[0] - reach), max(right, hub[0] + reach)
        top, bottom = min(top, hub[1] - reach), max(bottom, hub[1] + reach)
    metres = max(right - left, bottom - top)
    scale = (BOX - 2 * MARGIN) / metres
    middle = ((left + right) / 2, (top + bottom) / 2)

    def place(geometry):
        # Upstream points the nose up; the map rotates shapes that point east.
        moved = affinity.translate(geometry, -middle[0], -middle[1])
        turned = moved if record.get("upright") else affinity.affine_transform(moved, [0, -1, 1, 0, 0, 0])
        return affinity.translate(affinity.scale(turned, scale, scale, origin=(0, 0)), BOX / 2, BOX / 2)

    solid = place(outline).buffer(.8).simplify(1.1)
    body = "".join(compact(part.exterior.coords, True) for part in parts(solid) if part.area > 60)
    lines = []
    if record.get("details", True) and not record.get("rotor"):
        inside = place(outline).buffer(-2)
        for line in details:
            visible = place(line).intersection(inside).simplify(1.6)
            lines += [compact(part.coords, False) for part in parts(visible) if part.geom_type == "LineString" and part.length > 14]
    # A few drawings are not at the scale of the others: the manifest gives their real size.
    shape = {"metres": record.get("metres", round(metres, 1)), "body": body}
    if lines:
        shape["detail"] = "".join(lines)
    if ends:
        cx, cy = place(Point(hub)).coords[0]
        blades = [LineString([(cx, cy), place(Point(end)).coords[0]]).buffer(7, cap_style="flat") for end in ends]
        rotor = unary_union([*blades, Point(cx, cy).buffer(15, quad_segs=3)]).simplify(1)
        shape["rotor"] = {"x": round(cx), "y": round(cy), "path": "".join(compact(part.exterior.coords, True) for part in parts(rotor))}
    if record.get("upright"):
        shape["upright"] = True
    return shape


def by_class(manifest, known, cache, offline):
    """{shape: "CODE CODE"} for every ICAO type without a drawing, from its official description.

    A class rule is a description such as L2J (land plane, two engines, jet), with /L, /M or /H
    when the weight changes the drawing.
    """
    source = manifest["descriptions"]
    described = json.loads(fetch(source, source, cache, offline, "icao-types.json"))
    shape_of = {rule: shape for shape, rules in manifest["classes"].items() for rule in rules.split()}
    placed = {}
    for code, (_, description, weight, *_) in sorted(described.items()):
        shape = shape_of.get(f"{description}/{weight}") or shape_of.get(description)
        if shape and code not in known and re.fullmatch(r"[A-Z0-9]{2,4}", code):
            placed.setdefault(shape, []).append(code)
    return {shape: " ".join(codes) for shape, codes in sorted(placed.items())}


def save(path, content, check):
    if check:
        if not path.exists() or path.read_text() != content:
            raise SystemExit(f"Generated file is stale: {path.relative_to(ROOT)}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/aircraft-shapes")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--check", action="store_true", help="compare the generated files without rewriting them")
    args = parser.parse_args()
    manifest = json.loads((DATA / "manifest.json").read_text())
    shapes, types = {}, {}
    for key, record in manifest["shapes"].items():
        shapes[key] = build_shape(fetch(manifest["source"], record, args.cache, args.offline), record)
        # A family member borrows the closest drawing: "~" marks it, so the app can tell the two apart.
        for mark, codes in (("", record.get("types", "")), ("~", record.get("families", ""))):
            for code in codes.split():
                if code in types:
                    raise ValueError(f"Duplicate type: {code}")
                types[code] = mark + key
    classes = by_class(manifest, types, args.cache, args.offline)
    text = json.dumps({"box": BOX, "shapes": shapes, "types": types, "classes": classes}, separators=(",", ":"), ensure_ascii=False) + "\n"
    save(DATA / "shapes.json", text, args.check)
    # GPL-3.0: the licence, the credits and where to find the source travel with the site.
    for name in ("README.md", "GPL-3.0.txt", "manifest.json"):
        save(PUBLIC / name, (DATA / name).read_text(), args.check)
    print(f"{len(shapes)} shapes, {len(types)} type codes, {sum(len(codes.split()) for codes in classes.values())} by class, {len(text) / 1000:.0f} kB")


if __name__ == "__main__":
    main()
