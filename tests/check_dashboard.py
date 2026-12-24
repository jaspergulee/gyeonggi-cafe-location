"""대시보드와 파이썬 계산의 일치 여부 (macOS WebKit)

uv run --with pyobjc-framework-WebKit --with pyobjc-framework-Cocoa python tests/check_dashboard.py
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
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

ANALYZE = """JSON.stringify({
  spots: %s.map(([lat, lon]) => analyze({lat, lon})),
  addresses: %s.map(q => { const r = locate(q); return r.lat ? TM.fwd(r.lat, r.lon) : null; })
})"""

LAYOUT = """JSON.stringify({
  text: document.body.innerText,
  overflow: document.documentElement.scrollWidth - innerWidth,
  figures: [...document.querySelectorAll("figure")].map(f => f.querySelectorAll("path, line").length),
  errors: window.errors
})"""

SEARCH = """(() => {
  const count = s => document.querySelectorAll(s).length;
  const state = () => [count("#compare tbody tr"), count(".pin.no"), PLACES.indexOf(SELECTED)];
  const run = text => { document.querySelector("#q").value = text; search(); return state(); };
  const examples = document.querySelector("#q").placeholder.split("\\n").slice(1);
  const out = [run(examples.join("\\n")), run(examples.join("\\n"))];
  document.querySelectorAll("#compare tbody tr")[1].click();
  out.push(state(), run(examples[0]));
  document.querySelector("#reset").click();
  out.push(state());
  return JSON.stringify(out);
})()"""
SEARCH_RESULT = [[3, 3, 0], [3, 3, 0], [3, 3, 1], [1, 1, 0], [0, 0, -1]]


def run_page(script: str, width: int = 1280) -> dict:
    import AppKit
    import WebKit
    from Foundation import NSURL, NSDate, NSMakeRect, NSRunLoop

    app = AppKit.NSApplication.sharedApplication()
    app.setActivationPolicy_(AppKit.NSApplicationActivationPolicyProhibited)
    hook = "window.errors = []; addEventListener('error', e => errors.push(e.message));"
    config = WebKit.WKWebViewConfiguration.alloc().init()
    config.userContentController().addUserScript_(
        WebKit.WKUserScript.alloc().initWithSource_injectionTime_forMainFrameOnly_(hook, 0, True)
    )
    frame = NSMakeRect(0, 0, width, 900)
    view = WebKit.WKWebView.alloc().initWithFrame_configuration_(frame, config)
    url = NSURL.fileURLWithPath_(str(PAGE))
    view.loadFileURL_allowingReadAccessToURL_(url, url.URLByDeletingLastPathComponent())

    def wait(done, limit: float = 60) -> None:
        start = time.time()
        while not done() and time.time() - start < limit:
            step = NSDate.dateWithTimeIntervalSinceNow_(0.1)
            NSRunLoop.currentRunLoop().runUntilDate_(step)

    result, opened = [], time.time()
    wait(lambda: not view.isLoading() and time.time() - opened > 2)
    view.evaluateJavaScript_completionHandler_(script, lambda r, e: result.append((r, e)))
    wait(lambda: result)
    value, error = result[0]
    if error:
        raise RuntimeError(error)
    return json.loads(value)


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

    points = np.column_stack([lat, lon]).tolist()
    page = run_page(ANALYZE % (json.dumps(points), json.dumps(queries, ensure_ascii=False)))
    bad = check_spots(spots, score, page["spots"], xy)
    found = [
        p is not None and np.hypot(p[0] - t.x, p[1] - t.y) < 60
        for p, t in zip(page["addresses"], picked)
    ]
    if np.mean(found) < 0.99:
        bad.append(f"주소 일치 {sum(found)}/{len(found)}")

    results = json.loads((OUT / "results.json").read_text(encoding="utf-8"))
    shown = [f"{results['models']['spot'][0]:.1f}점", f"{results['deciles'][0]:.0f}%"]
    for width in (1280, 390):
        layout = run_page(LAYOUT, width)
        bad += layout["errors"] + [f"{width}px: {s} 없음" for s in shown if s not in layout["text"]]
        if layout["overflow"] > 0 or len(layout["figures"]) != 5 or min(layout["figures"]) < 4:
            bad.append(f"{width}px 화면 구성: {layout['overflow']}, {layout['figures']}")
        bad += [f"{width}px: {w}" for w in ("undefined", "NaN") if w in layout["text"]]
    if (state := run_page(SEARCH)) != SEARCH_RESULT:
        bad.append(f"검색: {state}")

    print("\n".join(bad) or f"일치: 지점 {len(xy)}곳, 주소 {sum(found)}/{len(found)}건")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
