const page = document.body,
  VIEWS = ["map", "site", "why", "trust", "after"],
  LINE = 24;
const view = () => page.dataset.view,
  home = () => view() === "map",
  styled = (map, run) => (map.style?._loaded ? run() : map.once("style.load", run));

let complaints = [];

/** Changes the page: map is the first one, site the map of a place, the others are analysis */
function show(name, push = true) {
  if (name === "site" && !SELECTED) name = "map";
  const before = view(),
    site = name === "site";
  page.dataset.view = name;
  for (const a of $("#nav").children)
    a.classList.toggle("on", a.hash === "#" + (site ? "map" : name));
  hintAddress();
  (site ? $("#tray") : page).append($("#legend"));
  if (push && location.hash !== "#" + name) history.pushState(null, "", "#" + name);
  if (name !== before) {
    shut();
    scrollTo(0, 0);
    rest(500);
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
  tag();
}

/** A place picked on a map. The analysis pages mark it and stay */
function select(r) {
  choose(r);
  if (home()) show("site");
  else if (view() !== "site") FIGURES.forEach(draw => draw());
}
const go = q => select(analyze(q));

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
  complaints = bad.map(q => q.error);
  complain();
  PLACES.splice(0, PLACES.length, ...good.map(q => Object.assign(analyze(q), { err: q.err })));
  table();
  choose(PLACES[0] ?? null);
  show(PLACES.length ? "site" : "map");
  const far = bad[0]?.far;
  if (far && !good.length) cupMap?.flyTo({ center: [far.lon, far.lat], zoom: 12 });
}

/** What went wrong with each address */
const complain = () => ($("#msg").textContent = complaints.map(text => text()).join("\n"));

function reset() {
  PLACES.length = 0;
  $("#q").value = "";
  complaints = [];
  complain();
  table();
  choose(null);
  show("map");
  rest(500);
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

function write() {
  summary();
  legend();
  controls();
}

/** Switches the language and leaves the chosen places and the maps where they are */
function speak(lang) {
  LANG = lang;
  history.replaceState(null, "", `?lang=${lang}${location.hash}`);
  hush();
  translate();
  write();
  complain();
  table();
  panel(SELECTED);
  pins();
  tag();
  for (const map of maps()) nameMap(map, map === scene);
  if (scene && SELECTED) {
    signpost(SELECTED);
    turnLabels();
  }
  FIGURES.forEach(draw => draw());
}
$("#lang").onclick = e => {
  const { lang } = e.target;
  if (!lang || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (lang !== LANG) speak(lang);
};

write();
pour();
route();
document.fonts.ready.then(() => FIGURES.forEach(draw => draw()));
requestAnimationFrame(() => page.classList.add("ready"));
