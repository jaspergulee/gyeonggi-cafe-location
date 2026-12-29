/* Map in the coffee cup: large on the first page, a small one at the bottom left elsewhere */
const cupBox = $("#cup"),
  back = $("#grow"),
  bubble = $("#spot"),
  phone = matchMedia("(max-width: 999px)"),
  HOME = [127.13, 37.565],
  MINI = [200, 96],
  PEEK = [400, 300],
  EARTH = 40075016.7 * Math.cos((37.56 * Math.PI) / 180);
let cupMap = null,
  scale = 1,
  opened = 0,
  timer = 0,
  calm = 0,
  inside = false,
  dragging = false;
const enlarged = () => cupBox.classList.contains("peek");

/** Zoom at which all of Gyeonggi fits in the cup */
const overview = () => Math.log2(EARTH / 512 / (157e3 / $("#cupmap").clientWidth));

function fit() {
  const size = cupBox.offsetWidth;
  page.style.setProperty("--mini", MINI[+phone.matches] / size);
  page.style.setProperty("--peek", Math.min(1, PEEK[+phone.matches] / size));
}

/** Labels, pins and controls to suit the size of the cup */
function level() {
  const open = home() || enlarged();
  scale = home() ? 1 : +page.style.getPropertyValue(enlarged() ? "--peek" : "--mini");
  cupBox.style.setProperty("--k", 1 / scale);
  if (!cupMap) return;
  styled(cupMap, () => {
    for (const id of ["city", "township"])
      cupMap.setLayoutProperty(id, "visibility", open ? "visible" : "none");
    cupMap.setLayoutProperty("city", "text-size", 13 / Math.max(scale, 0.5));
  });
  for (const key of ["scrollZoom", "doubleClickZoom", "touchZoomRotate", "keyboard", "boxZoom"])
    cupMap[key][open ? "enable" : "disable"]();
  if (open) cupMap.touchZoomRotate.disableRotation();
  grip();
  tag();
}

/** On a phone's first page a drag scrolls the page until the map is zoomed in */
function grip() {
  const still = phone.matches && home() && cupMap.getZoom() < overview() + 0.3;
  cupMap.dragPan[(home() || enlarged()) && !still ? "enable" : "disable"]();
}

/** When zoomed out, a click picks the nearest scored point */
function snap({ lng, lat }) {
  if (cupMap.getZoom() > 11.5) return { lat, lon: lng };
  const [x, y] = TM.fwd(lat, lng),
    reach = (EARTH / 512 / 2 ** cupMap.getZoom()) * (7 / scale),
    near = pointsNear(x, y, Math.min(reach, 4000)),
    shown = near.filter(p => ROAD.p[p.j] / 100 >= MIN_SCORE),
    best = (shown.length ? shown : near).reduce((a, p) => (!a || p.d < a.d ? p : a), null);
  return best ? at(best.x, best.y, {}) : { lat, lon: lng };
}

/** Township and score under the pointer */
function hint(e) {
  if (e.cafe || !(home() || enlarged())) return;
  const p = snap(e.lngLat),
    [x, y] = TM.fwd(p.lat, p.lon),
    near = pointsNear(x, y, REACH).reduce((a, q) => (!a || q.d < a.d ? q : a), null);
  if (near)
    say(e.originalEvent, [
      [addressName(NAMES[ROAD.town[near.j]]), rankText(ROAD.p[near.j] / 100)],
    ]);
  else hush();
}

function peek(on) {
  clearTimeout(timer);
  if (home() || on === enlarged()) return;
  timer = setTimeout(
    () => {
      cupBox.classList.toggle("peek", on);
      opened = performance.now();
      if (!on) rest();
      level();
      follow();
    },
    on ? 60 : 220,
  );
}

/** Shrinks on a page change, and ignores the mouse while shrinking */
function shut() {
  clearTimeout(timer);
  inside = false;
  calm = performance.now() + 700;
  cupBox.classList.remove("peek");
}

/** Back to the view of all Gyeonggi */
const rest = (duration = 300) =>
  cupMap?.easeTo({ center: HOME, zoom: overview(), bearing: 0, duration });

/** Name of a place picked from an analysis page, with a button that leads to it */
function tag() {
  const r = SELECTED;
  bubble.hidden = true;
  if (!r || !cupMap || !enlarged() || view() === "site") return;
  const lens = $("#cupmap").getBoundingClientRect(),
    p = cupMap.project([r.lon, r.lat]),
    half = cupMap.getContainer().clientWidth / 2;
  if (Math.hypot(p.x - half, p.y - half) > half) return;
  bubble.hidden = false;
  bubble.firstChild.textContent = `${short(r)} · ${r.kind === "ok" ? rankText(r.pct) : word("no_score")}`;
  const x = lens.left + (p.x / half / 2) * lens.width - bubble.offsetWidth / 2,
    y = lens.top + (p.y / half / 2) * lens.height - bubble.offsetHeight - 16;
  bubble.style.left = Math.max(8, Math.min(innerWidth - bubble.offsetWidth - 8, x)) + "px";
  bubble.style.top = y + "px";
}

/** Moves the name along while the cup grows */
function follow() {
  tag();
  if (performance.now() - opened < 400) requestAnimationFrame(follow);
}

/** Without WebGL: a picture instead of the map */
function flat() {
  page.classList.add("flat");
  $("#cupmap").style.backgroundImage = `url(${ART.relief})`;
}

function pour() {
  fit();
  try {
    cupMap = createMap("cupmap", false, {
      center: HOME,
      zoom: overview(),
      minZoom: overview() - 0.4,
      maxZoom: 16,
      maxBounds: [
        [125.7, 36.3],
        [128.5, 38.9],
      ],
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      clickTolerance: 6,
    });
  } catch {
    return flat();
  }
  let frame = 0;
  cupMap.on("click", e => {
    if (!home() && !(enlarged() && performance.now() - opened > 400)) return;
    go(snap(e.lngLat));
    if (phone.matches && view() === "site") peek(false);
  });
  cupMap.on("zoomend", grip);
  cupMap.on("move", tag);
  cupMap.on("dragstart", () => (dragging = true));
  cupMap.on("dragend", () => {
    dragging = false;
    if (!inside) peek(false);
  });
  cupMap.on("mousemove", e => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => hint(e));
  });
  cupMap.on("mouseout", () => {
    cancelAnimationFrame(frame);
    hush();
  });
  hoverCup();
}

/** The cup stays large while the mouse is on it or on the name. The button changes nothing */
function hoverCup() {
  const mouse = run => e => e.pointerType === "mouse" && run(),
    enter = () => {
      inside = true;
      peek(true);
    },
    leave = mouse(() => {
      inside = false;
      if (!dragging) peek(false);
    });
  for (const part of [cupBox, bubble]) {
    // a cup that slides under a resting mouse stays small, and a large one stays large
    part.addEventListener(
      "pointerenter",
      mouse(() => enlarged() && enter()),
    );
    part.addEventListener(
      "pointermove",
      mouse(() => inside || performance.now() < calm || enter()),
    );
    part.addEventListener("pointerleave", leave);
  }
  back.addEventListener(
    "pointerenter",
    mouse(() => clearTimeout(timer)),
  );
  back.addEventListener("pointerleave", leave);
  document.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" || back.contains(e.target)) return;
    inside = cupBox.contains(e.target) || bubble.contains(e.target);
    peek(inside);
  });
  bubble.lastChild.onclick = () => show("site");
}
