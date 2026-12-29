"""Checks the page in Chrome, in both languages. Needs index.html only, no raw data

uv run --group web python tests/check_screen.py
"""

import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

PAGE = Path(__file__).resolve().parents[1] / "index.html"
LANGUAGES = {"en": "", "ko": "?lang=ko"}  # the page opens in English
VIEWS = ("map", "site", "why", "trust", "after")
FIGURES = 10
GPU = ["--enable-gpu", "--ignore-gpu-blocklist"]

LAYOUT = """views => {
  search();
  const labels = () =>
    [...document.querySelectorAll("[aria-label]")].map(e => e.getAttribute("aria-label"));
  return views.map(view => {
    show(view);
    return {
      view: document.body.dataset.view,
      text: [document.body.innerText, ...labels(), ...marks.map(q => q.properties.text)].join("\\n"),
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


MINIMAP = "[view(), enlarged(), !bubble.hidden, cupMap.getZoom() > overview() + 0.5]"
TILT = """[scene.getPitch() === 0, !!scene.getTerrain(),
  ...["building", "footprint"].map(id => scene.getLayoutProperty(id, "visibility"))]"""
NOTES_USED = """() => {
  const notes = NOTES[LANG],
    labels = [...document.querySelectorAll(".info")].map(b => b.getAttribute("aria-label")),
    used = Object.keys(notes).filter(name => labels.includes(word("about", { name })));
  return {
    missing: [...document.querySelectorAll("figure, .kpi")]
      .filter(e => !e.querySelector(".info")).map(e => e.textContent.slice(0, 20)),
    unused: Object.keys(notes).filter(name => !used.includes(name)),
    unfilled: used.filter(name => fillIn(name).some(p => /[{}]|undefined|NaN/.test(p))),
  };
}"""
KEPT = """() => [PLACES.length, PLACES.indexOf(SELECTED), view(), $("#q").value,
  document.querySelectorAll("#compare tbody tr").length, scene.getPitch(),
  ...[scene.getZoom(), ...scene.getCenter().toArray()].map(v => v.toFixed(4))]"""
ROMAN = {
    "남양주시 조안면 다산로 767": "767 Dasan-ro, Joan-myeon, Namyangju-si",
    "가평군 북한강로 89번길 12": "12 Bukhangang-ro 89beon-gil, Gapyeong-gun",
    "양평군 옥천면 신복리 1-2": "1-2 Sinbok-ri, Okcheon-myeon, Yangpyeong-gun",
    "여주시 별내읍": "Byeollae-eup, Yeoju-si",
}


def check_layout(page: Page) -> list[str]:
    """Width, charts and texts of every view"""
    shown = page.evaluate("[points(RESULTS.models.spot[0]), percent(RESULTS.deciles[0])]")
    layout = page.evaluate(LAYOUT, VIEWS)
    text = "\n".join(q["text"] for q in layout)
    wrong = r"undefined|NaN|null|[{}]" + r"|[가-힣]+" * (page.evaluate("LANG") == "en")
    bad = [f"{s} not shown" for s in shown if s not in text]
    bad += [f"text: {w}" for w in set(re.findall(wrong, text)) - {"한국어"}]
    bad += [f"{q['view']}: {q['overflow']}px too wide" for q in layout if q["overflow"] > 0]
    shapes = [n for q in layout for n in q["shapes"]]
    if len(shapes) != FIGURES or min(shapes) < 3 or [q["view"] for q in layout] != list(VIEWS):
        bad.append(f"views: {shapes}")
    return bad


def check_moves(page: Page) -> list[str]:
    """Click on the map, small map, menu, back button"""
    view = lambda: page.evaluate("document.body.dataset.view")
    peek = lambda: page.evaluate("document.querySelector('#cup').classList.contains('peek')")
    page.evaluate("reset()")
    page.wait_for_function("cupMap.loaded() && !cupMap.isMoving()")
    page.wait_for_timeout(800)
    steps, box = [], page.locator("#cupmap").bounding_box()
    at = page.evaluate("cupMap.project([127.3478, 37.6073])")
    page.mouse.click(box["x"] + at["x"], box["y"] + at["y"])
    steps += [view(), page.evaluate("Math.hypot(SELECTED.x - 230698, SELECTED.y - 556414) < 3000")]
    steps.append(page.locator("#scene .pin.flag.on").count())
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
    page.click("#grow")
    steps.append(view())
    expected = ["site", True, 1, True, False, "why", "site", "why", "map"]
    return [] if steps == expected else [f"moves: {steps}"]


def check_minimap(page: Page) -> list[str]:
    """Small map: a button that stays put, zoom, the chosen place, the way to its details"""
    page.evaluate("reset(); select(analyze(locate(EXAMPLES[0]))); show('why')")
    state = lambda: page.evaluate(MINIMAP)
    button = lambda: page.locator("#grow").bounding_box()

    def hover() -> None:
        page.locator("#cup .hole").hover()
        page.wait_for_timeout(600)

    page.mouse.move(700, 40)
    page.wait_for_timeout(900)
    steps, first = [state()], button()
    hover()
    steps.append(state())
    fixed = button() == first
    page.mouse.wheel(0, -900)
    page.wait_for_timeout(700)
    page.locator("#cup .hole").click()
    steps.append(state())
    chosen = page.evaluate("title(SELECTED)")
    page.mouse.move(700, 40)
    page.wait_for_timeout(900)
    steps.append(state())
    kept = chosen == page.evaluate("title(SELECTED)") != page.evaluate("EXAMPLES[0]")
    hover()
    page.click("#spot button")
    page.wait_for_timeout(900)
    steps.append(state())
    hover()
    page.mouse.wheel(0, -900)
    page.wait_for_timeout(100)  # while it is still zooming
    page.click("#grow")
    page.wait_for_timeout(700)
    steps.append(state())
    expected = [
        ["why", False, False, False],
        ["why", True, True, False],
        ["why", True, True, True],
        ["why", False, False, False],
        ["site", False, False, False],
        ["map", False, False, False],
    ]
    good = steps == expected and fixed and kept
    return [] if good else [f"small map: {steps}, button fixed {fixed}, place kept {kept}"]


def check_tilt(page: Page) -> list[str]:
    """3D and flat"""
    page.evaluate("search()")
    page.wait_for_function("scene.loaded() && !scene.isMoving()")
    states = []
    for name in ("plane", "solid"):
        page.click(f"[data-tilt={name}]")
        page.wait_for_timeout(1300)
        states.append(page.evaluate(TILT))
    expected = [[True, False, "none", "visible"], [False, True, "visible", "none"]]
    return [] if states == expected else [f"3D and flat: {states}"]


def check_notes(page: Page) -> list[str]:
    """Every figure has a note, every note a figure, and all numbers are filled in"""
    page.evaluate("search()")
    return [f"notes {name}: {q}" for name, q in page.evaluate(NOTES_USED).items() if q]


def check_search(page: Page) -> list[str]:
    """Address search, choosing from the table, reset"""
    state = page.evaluate(SEARCH)
    return [] if state == SEARCH_RESULT else [f"search: {state}"]


def check_switch(page: Page) -> list[str]:
    """The other language and back: places and camera stay, texts change"""
    page.evaluate("search(); choose(PLACES[1])")
    page.wait_for_function("scene.loaded() && !scene.isMoving()")
    look = lambda: [page.evaluate(KEPT), page.evaluate("document.body.innerText")]
    (kept, text), (kept_there, other) = look(), (page.click("#lang [lang=en]"), look())[1]
    page.click("#lang [lang=ko]")
    good = kept == kept_there and text != other and look() == [kept, text]
    return [] if good else [f"language switch: {kept} / {kept_there} / {look()[0]}"]


def check_names(page: Page) -> list[str]:
    """Korean addresses in Latin letters, on the English page"""
    expected = [*ROMAN] if page.evaluate("LANG") == "ko" else [*ROMAN.values()]
    names = page.evaluate("names => names.map(addressName)", [*ROMAN])
    names = [name.replace("\u2060", "") for name in names]  # keeps a hyphen on the line
    return [f"address: {a} / {b}" for a, b in zip(names, expected) if a != b]


TEXTS = [check_search, check_notes, check_names, check_layout]
PARTS = [
    ("ko", 1280, [check_moves, check_minimap, check_tilt]),  # the same in both languages
    ("ko", 1280, [*TEXTS, check_switch]),
    ("en", 1280, TEXTS),
    ("ko", 390, [check_layout]),
    ("en", 390, [check_layout]),
]


def check(lang: str, width: int, checks: list) -> list[str]:
    bad = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=GPU)
        page = browser.new_page(viewport={"width": width, "height": 900}, locale="ko-KR")
        page.on("pageerror", lambda e: bad.append(str(e)))
        page.goto(PAGE.as_uri() + LANGUAGES[lang])
        if page.evaluate("LANG") != lang:
            bad.append("another language")
        for run in checks:
            bad += run(page)
        browser.close()
    return [f"{lang} {width}px {line}" for line in bad]


def main() -> None:
    with ThreadPoolExecutor(2) as pool:
        bad = [line for lines in pool.map(check, *zip(*PARTS)) for line in lines]
    good = f"{len(LANGUAGES)} languages, {len(VIEWS)} views, {FIGURES} figures: all good"
    print("\n".join(bad) or good)
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
