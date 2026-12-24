const page = document.body,
  VIEWS = ["map", "site", "why", "trust", "after"],
  EXAMPLES = $("#q").placeholder.split("\n").slice(1),
  LINE = 24;
const view = () => page.dataset.view,
  home = () => view() === "map",
  styled = (map, run) => (map.style?._loaded ? run() : map.once("style.load", run));

/** 쪽 전환. map 첫 화면, site 주변 지도, 나머지는 분석 */
function show(name, push = true) {
  if (name === "site" && !SELECTED) name = "map";
  const before = view(),
    site = name === "site";
  page.dataset.view = name;
  for (const a of $("#nav").children)
    a.classList.toggle("on", a.hash === "#" + (site ? "map" : name));
  $("#q").placeholder = site ? "주소 또는 좌표" : ["예)", ...EXAMPLES].join("\n");
  (site ? $("#tray") : page).append($("#legend"));
  if (push && location.hash !== "#" + name) history.pushState(null, "", "#" + name);
  if (name !== before) {
    cupBox.classList.remove("peek");
    scrollTo(0, 0);
    if (!home()) cupMap?.easeTo({ center: HOME, zoom: overview(), duration: 500 });
  }
  resizeBox();
  level();
  if (site) openScene();
  FIGURES.forEach(draw => draw());
}

function choose(r) {
  SELECTED = r;
  panel(r);
  if (r && view() === "site") focus(r);
  pins();
  document
    .querySelectorAll("#compare tbody tr")
    .forEach((row, i) => row.classList.toggle("on", PLACES[i] === r));
}

/** 지도에서 고른 위치 */
function go(q) {
  choose(analyze(q));
  show("site");
  pins();
}

function search() {
  const box = $("#q");
  if (!box.value.trim()) box.value = EXAMPLES.join("\n");
  const lines = box.value
      .split("\n")
      .map(s => s.trim())
      .filter(Boolean),
    found = [...new Set(lines)].slice(0, 20).map(locate),
    good = found.filter(q => q.lat),
    bad = found.filter(q => !q.lat);
  $("#msg").textContent = bad.map(q => q.error).join("\n");
  PLACES.splice(0, PLACES.length, ...good.map(q => Object.assign(analyze(q), { err: q.err })));
  table();
  choose(PLACES[0] ?? null);
  show(PLACES.length ? "site" : "map");
  pins();
  const far = bad[0]?.far;
  if (far && !good.length) cupMap?.flyTo({ center: [far.lon, far.lat], zoom: 12 });
}

function reset() {
  PLACES.length = 0;
  $("#q").value = "";
  $("#msg").textContent = "";
  table();
  choose(null);
  show("map");
  cupMap?.easeTo({ center: HOME, zoom: overview(), duration: 500 });
}

function resizeBox() {
  const q = $("#q"),
    [least, most] = view() === "site" ? [1, 3] : [4, 7],
    lines = Math.max(least, Math.min(most, q.value.split("\n").length));
  q.style.height = lines * LINE + 20 + "px";
}

$("#find").onsubmit = e => {
  e.preventDefault();
  search();
};
$("#q").onkeydown = e => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  search();
};
$("#q").oninput = resizeBox;
$("#reset").onclick = reset;
$("#nav").onclick = e => {
  if (e.target.hash !== "#map" || !SELECTED || home() || view() === "site") return;
  e.preventDefault();
  show("site");
};

const route = () => {
  const name = location.hash.slice(1);
  show(VIEWS.includes(name) ? name : "map", false);
};
addEventListener("popstate", route);
addEventListener("hashchange", route);

let wait = 0;
addEventListener("resize", () => {
  clearTimeout(wait);
  wait = setTimeout(() => {
    fit();
    level();
    cupMap?.setMinZoom(overview() - 0.4);
    if (!home()) cupMap?.jumpTo({ center: HOME, zoom: overview() });
    FIGURES.forEach(draw => draw());
  }, 150);
});

summary();
legend();
controls();
pour();
route();
requestAnimationFrame(() => page.classList.add("ready"));
