/* 커피잔 지도: 첫 화면에서는 크게, 다른 쪽에서는 왼쪽 아래 축소 지도 */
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

/** 경기도 전체가 잔에 들어오는 배율 */
const overview = () => Math.log2(EARTH / 512 / (157e3 / $("#cupmap").clientWidth));

function fit() {
  const size = cupBox.offsetWidth;
  page.style.setProperty("--mini", MINI[+phone.matches] / size);
  page.style.setProperty("--peek", Math.min(1, PEEK[+phone.matches] / size));
}

/** 잔 크기에 맞춰 이름표, 핀, 조작 방식 조정 */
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

/** 휴대폰 첫 화면은 확대 전까지 끌기 대신 화면 이동 */
function grip() {
  const still = phone.matches && home() && cupMap.getZoom() < overview() + 0.3;
  cupMap.dragPan[(home() || enlarged()) && !still ? "enable" : "disable"]();
}

/** 넓은 지도에서는 가장 가까운 점수 지점 선택 */
function snap({ lng, lat }) {
  if (cupMap.getZoom() > 11.5) return { lat, lon: lng };
  const [x, y] = TM.fwd(lat, lng),
    reach = (EARTH / 512 / 2 ** cupMap.getZoom()) * (7 / scale),
    near = pointsNear(x, y, Math.min(reach, 4000)),
    shown = near.filter(p => ROAD.p[p.j] / 100 >= MIN_SCORE),
    best = (shown.length ? shown : near).reduce((a, p) => (!a || p.d < a.d ? p : a), null);
  return best ? at(best.x, best.y, {}) : { lat, lon: lng };
}

/** 가리킨 곳의 읍·면과 점수 */
function hint(e) {
  if (e.cafe || !(home() || enlarged())) return;
  const p = snap(e.lngLat),
    [x, y] = TM.fwd(p.lat, p.lon),
    near = pointsNear(x, y, REACH).reduce((a, q) => (!a || q.d < a.d ? q : a), null);
  if (near) say(e.originalEvent, [[NAMES[ROAD.town[near.j]], rankText(ROAD.p[near.j] / 100)]]);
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

/** 쪽을 옮기면 축소. 줄어드는 동안에는 마우스가 지나가도 그대로 */
function shut() {
  clearTimeout(timer);
  inside = false;
  calm = performance.now() + 700;
  cupBox.classList.remove("peek");
}

/** 경기도 전체가 보이는 처음 상태 */
const rest = (duration = 300) =>
  cupMap?.easeTo({ center: HOME, zoom: overview(), bearing: 0, duration });

/** 분석 쪽에서 고른 위치의 이름표와 이동 단추 */
function tag() {
  const r = SELECTED;
  bubble.hidden = true;
  if (!r || !cupMap || !enlarged() || view() === "site") return;
  const lens = $("#cupmap").getBoundingClientRect(),
    p = cupMap.project([r.lon, r.lat]),
    half = cupMap.getContainer().clientWidth / 2;
  if (Math.hypot(p.x - half, p.y - half) > half) return;
  bubble.hidden = false;
  bubble.firstChild.textContent = `${short(r)} · ${r.kind === "ok" ? rankText(r.pct) : "점수 없음"}`;
  const x = lens.left + (p.x / half / 2) * lens.width - bubble.offsetWidth / 2,
    y = lens.top + (p.y / half / 2) * lens.height - bubble.offsetHeight - 16;
  bubble.style.left = Math.max(8, Math.min(innerWidth - bubble.offsetWidth - 8, x)) + "px";
  bubble.style.top = y + "px";
}

/** 잔이 커지는 동안 이름표도 함께 이동 */
function follow() {
  tag();
  if (performance.now() - opened < 400) requestAnimationFrame(follow);
}

/** WebGL 미지원: 그림 지도로 대체 */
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

/** 마우스가 잔이나 이름표에 있는 동안 확대. 단추 위에서는 크기를 바꾸지 않음 */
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
    // 멈춘 마우스 밑으로 잔이 지나갈 때는 확대하지 않고, 이미 커진 잔은 유지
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
