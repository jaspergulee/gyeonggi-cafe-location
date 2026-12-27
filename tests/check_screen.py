"""화면 동작 점검 (Chrome). 원자료 없이 index.html만으로 실행

uv run --group web python tests/check_screen.py
"""

import sys
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

PAGE = Path(__file__).resolve().parents[1] / "index.html"
VIEWS = ("map", "site", "why", "trust", "after")
FIGURES = 10
GPU = ["--enable-gpu", "--ignore-gpu-blocklist"]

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


MINIMAP = "[view(), enlarged(), !bubble.hidden, cupMap.getZoom() > overview() + 0.5]"
TILT = """[scene.getPitch() === 0, !!scene.getTerrain(),
  ...["building", "footprint"].map(id => scene.getLayoutProperty(id, "visibility"))]"""
NOTES = """() => {
  const names = [...document.querySelectorAll(".info")]
    .map(b => b.getAttribute("aria-label").replace(/ 설명$/, ""));
  return {
    없음: [...document.querySelectorAll("figure, .kpi")]
      .filter(e => !e.querySelector(".info")).map(e => e.textContent.slice(0, 20)),
    남음: Object.keys(NOTES).filter(name => !names.includes(name)),
    숫자: names.filter(name => fillIn(name).some(p => /[{}]|undefined|NaN/.test(p))),
  };
}"""


def check_layout(page: Page) -> list[str]:
    """쪽별 가로 넘침, 도표, 표기"""
    width, bad = page.viewport_size["width"], []
    shown = page.evaluate("[RESULTS.models.spot[0].toFixed(1) + '점', percent(RESULTS.deciles[0])]")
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
    return [] if steps == expected else [f"화면 이동: {steps}"]


def check_minimap(page: Page) -> list[str]:
    """축소 지도: 움직이지 않는 단추, 확대, 고른 위치 유지, 자세히 보기"""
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
    page.wait_for_timeout(100)  # 확대가 진행되는 도중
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
    return [] if good else [f"축소 지도: {steps}, 단추 고정 {fixed}, 위치 유지 {kept}"]


def check_tilt(page: Page) -> list[str]:
    """입체와 평면 전환"""
    page.evaluate("search()")
    page.wait_for_function("scene.loaded() && !scene.isMoving()")
    states = []
    for name in ("plane", "solid"):
        page.click(f"[data-tilt={name}]")
        page.wait_for_timeout(1300)
        states.append(page.evaluate(TILT))
    expected = [[True, False, "none", "visible"], [False, True, "visible", "none"]]
    return [] if states == expected else [f"입체·평면: {states}"]


def check_notes(page: Page) -> list[str]:
    """도표와 설명의 짝, 채워지지 않은 숫자"""
    page.evaluate("search()")
    return [f"설명 {name}: {found}" for name, found in page.evaluate(NOTES).items() if found]


def check_search(page: Page) -> list[str]:
    """주소 검색, 표에서 고르기, 초기화"""
    state = page.evaluate(SEARCH)
    return [] if state == SEARCH_RESULT else [f"검색: {state}"]


def main() -> None:
    bad = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", args=GPU)

        def visit(width: int) -> Page:
            page = browser.new_page(viewport={"width": width, "height": 900})
            page.on("pageerror", lambda e: bad.append(f"{width}px: {e}"))
            page.goto(PAGE.as_uri())
            return page

        page = visit(1280)
        for check in (check_moves, check_search, check_minimap, check_tilt, check_notes):
            bad += check(page)
        bad += check_layout(page) + check_layout(visit(390))
        browser.close()
    print("\n".join(bad) or f"화면 {len(VIEWS)}쪽, 도표 {FIGURES}개 정상")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
