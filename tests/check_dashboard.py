"""대시보드와 파이썬 계산의 일치 여부, 도로 누락, 화면 동작 (Chrome)

uv run --group web python tests/check_dashboard.py
"""

import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
from playwright.sync_api import Page, sync_playwright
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

VIEWS = ("map", "site", "why", "trust", "after")
FIGURES = 10

ANALYZE = """([spots, addresses]) => ({
  spots: spots.map(([lat, lon]) => analyze({lat, lon})),
  addresses: addresses.map(q => { const r = locate(q); return r.lat ? TM.fwd(r.lat, r.lon) : null; })
})"""

LAYOUT = """views => {
  search();
  return views.map(view => {
    show(view);
    return {
      view: document.body.dataset.view,
      text: document.body.innerText,
      overflow: document.documentElement.scrollWidth - innerWidth,
      shapes: [...document.querySelectorAll(`#view-${view} figure`)]
        .map(f => f.querySelectorAll("path, rect, line").length)
    };
  });
}"""

SEARCH = """() => {
  const count = s => document.querySelectorAll(s).length;
  const state = () => [count("#compare tbody tr"), count("#cupmap .pin.no"), PLACES.indexOf(SELECTED), document.body.dataset.view];
  const run = text => { document.querySelector("#q").value = text; search(); return state(); };
  const out = [run(EXAMPLES.join("\\n")), run(EXAMPLES.join("\\n"))];
  document.querySelectorAll("#compare tbody tr")[1].click();
  out.push(state(), run(EXAMPLES[0]), run("경기도 없는면 없는리 1"));
  document.querySelector("#reset").click();
  out.push(state());
  return out;
}"""
SEARCH_RESULT = [
    [3, 3, 0, "site"],
    [3, 3, 0, "site"],
    [3, 3, 1, "site"],
    [1, 1, 0, "site"],
    [0, 0, -1, "map"],
    [0, 0, -1, "map"],
]


def check_layout(page: Page, shown: list[str]) -> list[str]:
    """쪽별 가로 넘침, 도표, 표기"""
    width, bad = page.viewport_size["width"], []
    layout = page.evaluate(LAYOUT, VIEWS)
    text = "\n".join(q["text"] for q in layout)
    bad += [f"{width}px: {s} 없음" for s in shown if s not in text]
    bad += [f"{width}px: {w}" for w in ("undefined", "NaN", "null") if w in text]
    bad += [f"{width}px {q['view']}: 가로 {q['overflow']}px" for q in layout if q["overflow"] > 0]
    shapes = [n for q in layout for n in q["shapes"]]
    if len(shapes) != FIGURES or min(shapes) < 3 or [q["view"] for q in layout] != list(VIEWS):
        bad.append(f"{width}px 화면 구성: {shapes}")
    return bad


def check_moves(page: Page) -> list[str]:
    """지도 클릭, 축소 지도 확대, 메뉴, 뒤로 가기"""
    view = lambda: page.evaluate("document.body.dataset.view")
    peek = lambda: page.evaluate("document.querySelector('#cup').classList.contains('peek')")
    page.evaluate("reset()")
    page.wait_for_function("cupMap.loaded() && !cupMap.isMoving()")
    page.wait_for_timeout(800)
    steps, box = [], page.locator("#cupmap").bounding_box()
    at = page.evaluate("cupMap.project([127.3478, 37.6073])")
    page.mouse.click(box["x"] + at["x"], box["y"] + at["y"])
    steps += [view(), page.evaluate("Math.hypot(SELECTED.x - 230698, SELECTED.y - 556414) < 3000")]
    page.wait_for_timeout(900)
    page.locator("#cup .hole").hover()
    page.wait_for_timeout(500)
    steps.append(peek())
    page.mouse.move(700, 40)
    page.wait_for_timeout(500)
    steps.append(peek())
    for name in ("why", "map"):
        page.click(f"#nav a[href='#{name}']")
        steps.append(view())
    page.go_back()
    steps.append(view())
    page.click(".grow")
    steps.append(view())
    expected = ["site", True, True, False, "why", "site", "why", "map"]
    return [] if steps == expected else [f"화면 이동: {steps}"]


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
    """임의의 도로를 20m씩 따라간 지점 수, 그중 60m 안에 후보지가 없는 비율"""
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

    results = json.loads((OUT / "results.json").read_text(encoding="utf-8"))
    shown = [f"{results['models']['spot'][0]:.1f}점", f"{results['deciles'][0]:.0f}%"]
    with sync_playwright() as p:
        browser, bad = p.chromium.launch(channel="chrome"), []

        def visit(width: int) -> Page:
            page = browser.new_page(viewport={"width": width, "height": 900})
            page.on("pageerror", lambda e: bad.append(f"{width}px: {e}"))
            page.goto(PAGE.as_uri())
            return page

        page = visit(1280)
        answer = page.evaluate(ANALYZE, [np.column_stack([lat, lon]).tolist(), queries])
        if (state := page.evaluate(SEARCH)) != SEARCH_RESULT:
            bad.append(f"검색: {state}")
        bad += check_moves(page) + check_layout(page, shown) + check_layout(visit(390), shown)
        browser.close()

    bad += check_spots(spots, score, answer["spots"], xy)
    found = [
        p is not None and np.hypot(p[0] - t.x, p[1] - t.y) < 60
        for p, t in zip(answer["addresses"], picked)
    ]
    if np.mean(found) < 0.99:
        bad.append(f"주소 일치 {sum(found)}/{len(found)}")
    walked, missing = missing_roads(spots)
    if missing > 0.001:
        bad.append(f"도로 누락 {missing:.2%}")
    summary = f"일치: 지점 {len(xy)}곳, 주소 {sum(found)}/{len(found)}건"
    print("\n".join(bad) or f"{summary}, 도로 {walked:,}지점 중 누락 {missing:.2%}")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
