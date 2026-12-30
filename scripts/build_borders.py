"""Build src/features/jet/borders.json from Natural Earth (public domain).

    curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson
    python3 scripts/build_borders.py ne_50m_admin_0_countries.geojson

Shape: {ISO country: [continent, [ring, ...]]}, a ring being [lon, lat, dlon, dlat, ...] in tenths of a degree.
Holes are left out: an enclave belongs to its own country too, which is precise enough to say what is overhead.
"""
import json
import sys
from pathlib import Path

TOLERANCE = 0.08


def simplify(points):
    """Douglas-Peucker, without recursion."""
    keep, stack = {0, len(points) - 1}, [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        (ax, ay), (bx, by) = points[first], points[last]
        length = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        worst, at = 0, None
        for i in range(first + 1, last):
            x, y = points[i]
            gap = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length if length else ((x - ax) ** 2 + (y - ay) ** 2) ** 0.5
            if gap > worst:
                worst, at = gap, i
        if worst > TOLERANCE:
            keep.add(at)
            stack += [(first, at), (at, last)]
    return [points[i] for i in sorted(keep)]


def ring(points):
    cells = []
    for x, y in simplify(points):
        cell = (round(x * 10), round(y * 10))
        if not cells or cells[-1] != cell:
            cells.append(cell)
    if len(cells) < 4:
        # Smaller than the grid: keep its box, or Singapore and Malta would vanish.
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        west, east, south, north = int(min(xs) * 10 // 1), int(max(xs) * 10 // 1) + 1, int(min(ys) * 10 // 1), int(max(ys) * 10 // 1) + 1
        cells = [(west, south), (east, south), (east, north), (west, north)]
    flat, before = [], (0, 0)
    for cell in cells:
        flat += [cell[0] - before[0], cell[1] - before[1]]
        before = cell
    return flat


def main(source):
    countries = {}
    for feature in json.loads(Path(source).read_text())["features"]:
        about, shape = feature["properties"], feature["geometry"]
        code = about["ISO_A2_EH"] if about["ISO_A2_EH"] != "-99" else about["ISO_A2"]
        if len(code) != 2:
            continue
        polygons = shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]
        outlines = sorted((polygon[0] for polygon in polygons), key=lambda points: -area(points))
        # Islets add weight and no aircraft: keep the largest pieces and anything over 0.05 square degree.
        kept = [points for i, points in enumerate(outlines) if i == 0 or area(points) > 0.05]
        rings = [ring(points) for points in kept]
        if code in countries:
            countries[code][1].extend(rings)
        else:
            countries[code] = [about["CONTINENT"], rings]
    target = Path(__file__).resolve().parent.parent / "src/features/jet/borders.json"
    target.write_text(json.dumps(dict(sorted(countries.items())), separators=(",", ":")) + "\n")
    print(len(countries), "countries,", target.stat().st_size, "bytes")


def area(points):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:]))) / 2


if __name__ == "__main__":
    main(sys.argv[1])
