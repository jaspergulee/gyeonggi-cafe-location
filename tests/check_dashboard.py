"""Compares the page with the Python results and looks for missing roads (Chrome)

uv run --group web python tests/check_dashboard.py
"""

import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
from playwright.sync_api import sync_playwright
from pyproj import Transformer

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import address
import geo
from config import CRS, NEAR, OUT, WALK
from dashboard import PAGE
from evaluate import load
from stats import percentile

REACH = 300
TOLERANCE = {"apt": 3, "off": 2, "pct": 0.02, "near": 1.5, "view": 0.6, "distance": 0.03}


ANALYZE = """([spots, addresses]) => ({
  spots: spots.map(([lat, lon]) => analyze({lat, lon})),
  addresses: addresses.map(q => { const r = locate(q); return r.lat ? TM.fwd(r.lat, r.lon) : null; })
})"""


def check_spots(spots, score, pages, xy) -> list[str]:
    X, view = spots.features(), spots.points["view_rank"].to_numpy(float)
    apartment = geo.apartments().query(xy)[0]
    bad = []
    for i, (p, page) in enumerate(zip(xy, pages)):
        near = np.array(spots.tree.query_ball_point(p, NEAR), int)
        d = np.sort(np.hypot(*(spots.xy[near] - p).T))
        if abs(apartment[i] - WALK) < 3 or (len(d) and abs(d[0] - REACH) < 2):
            continue
        kind = "ok"
        if apartment[i] <= WALK:
            kind = "walk"
        elif not len(d):
            kind = "out"
        elif d[0] > REACH:
            kind = "far"
        if page["kind"] != kind:
            bad.append(f"{i}: {kind} / {page['kind']}")
        if kind != "ok" or (len(d) > 1 and d[1] - d[0] < 3):
            continue
        j = spots.tree.query(p)[1]
        rank = percentile(score[near], [int(np.nonzero(near == j)[0][0])])[0]
        expected = {"apt": apartment[i], "off": d[0], "pct": score[j], "near": rank}
        if not np.isnan(view[j]):
            expected["view"] = view[j]
        bad += [
            f"{i} {key}: {v:.2f} / {page[key]:.2f}"
            for key, v in expected.items()
            if abs(v - page[key]) > TOLERANCE[key]
        ]
        for f, m in zip(page["feat"], np.expm1(X[j])):
            if abs(f["m"] - m) > TOLERANCE["distance"] * max(m, 40):
                bad.append(f"{i} {f['k']}: {m:.0f}m / {f['m']:.0f}m")
    return bad


def missing_roads(spots, count: int = 20_000) -> tuple[int, float]:
    """Points every 20 m along random roads, and the share without a candidate within 60 m"""
    roads = gpd.read_parquet(geo.OSM / "roads.parquet", columns=["fclass", "geometry"])
    kinds = [k for k in geo.SPEED if not k.startswith("motorway")]
    roads = roads[roads["fclass"].isin(kinds)].sample(count, random_state=7).to_crs(CRS)
    p = shapely.get_coordinates(shapely.segmentize(roads.geometry.to_numpy(), 20))
    towns = geo.suburbs().union_all()
    shapely.prepare(towns)
    p = p[shapely.contains_xy(towns, *p.T)]
    p = p[geo.apartments().query(p)[0] > WALK]
    return len(p), (spots.tree.query(p)[0] > 60).mean()


def main() -> None:
    _, spots, model = load()
    score = percentile(model.fit().score())
    rng = np.random.default_rng(7)
    xy = spots.xy[rng.integers(0, len(spots.xy), 70)] + rng.uniform(-220, 220, (70, 2))
    xy = np.vstack([xy, rng.uniform(spots.xy.min(0), spots.xy.max(0), (10, 2))])
    lon, lat = np.round(geo.lonlat(xy), 6)
    to_xy = Transformer.from_crs("EPSG:4326", CRS, always_xy=True).transform
    xy = np.column_stack(to_xy(lon, lat))

    tables = address.tables().values()
    picked = [t for T in tables for t in T.sample(200, random_state=7).itertuples()]
    queries = [f"{t.city} {t.town} {t.key} {t.n}" + f"-{t.sub}" * (t.sub > 0) for t in picked]

    bad = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.goto(PAGE.as_uri())
        answer = page.evaluate(ANALYZE, [np.column_stack([lat, lon]).tolist(), queries])
        if page.evaluate("RESULTS") != json.loads(
            (OUT / "results.json").read_text(encoding="utf-8")
        ):
            bad.append("results: not the same as results.json")
        browser.close()

    bad += check_spots(spots, score, answer["spots"], xy)
    found = [
        p is not None and np.hypot(p[0] - t.x, p[1] - t.y) < 60
        for p, t in zip(answer["addresses"], picked)
    ]
    if np.mean(found) < 0.99:
        bad.append(f"addresses found: {sum(found)}/{len(found)}")
    walked, missing = missing_roads(spots)
    if missing > 0.001:
        bad.append(f"missing roads: {missing:.2%}")
    summary = f"{len(xy)} points and {sum(found)}/{len(found)} addresses match"
    print("\n".join(bad) or f"{summary}, {missing:.2%} of {walked:,} road points missing")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
