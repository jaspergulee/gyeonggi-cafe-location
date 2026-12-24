/* 커피잔 지도: 첫 화면에서는 크게, 다른 쪽에서는 왼쪽 아래 축소 지도 */
const cupBox = $("#cup"),
  lens = $("#lens"),
  phone = matchMedia("(max-width: 999px)"),
  HOME = [127.13, 37.565],
  MINI = [200, 96],
  PEEK = [400, 300],
  EARTH = 40075016.7 * Math.cos((37.56 * Math.PI) / 180);
let cupMap = null,
  scale = 1,
  opened = 0,
  timer = 0;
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
  const now = enlarged() ? "--peek" : "--mini";
  scale = home() ? 1 : +page.style.getPropertyValue(now);
  cupBox.style.setProperty("--k", 1 / scale);
  if (!cupMap) return;
  styled(cupMap, () => {
    const visibility = home() || enlarged() ? "visible" : "none";
    for (const id of ["city", "township"]) cupMap.setLayoutProperty(id, "visibility", visibility);
    cupMap.setLayoutProperty("city", "text-size", 13 / Math.max(scale, 0.5));
  });
  for (const key of ["scrollZoom", "doubleClickZoom", "touchZoomRotate", "keyboard", "boxZoom"])
    cupMap[key][home() ? "enable" : "disable"]();
  if (home()) cupMap.touchZoomRotate.disableRotation();
  grip();
  outline();
}

/** 휴대폰 첫 화면은 확대 전까지 끌기 대신 화면 이동 */
function grip() {
  const still = phone.matches && cupMap.getZoom() < overview() + 0.3;
  cupMap.dragPan[home() && !still ? "enable" : "disable"]();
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
      level();
    },
    on ? 60 : 140,
  );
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
    });
  } catch {
    return flat();
  }
  let frame = 0;
  cupMap.on("click", e => {
    if (!home() && !(enlarged() && performance.now() - opened > 400)) return;
    go(snap(e.lngLat));
    if (phone.matches) peek(false);
  });
  cupMap.on("zoomend", grip);
  cupMap.on("move", outline);
  cupMap.on("mousemove", e => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => hint(e));
  });
  cupMap.on("mouseout", () => {
    cancelAnimationFrame(frame);
    hush();
  });
  cupBox.addEventListener("pointerenter", e => e.pointerType === "mouse" && peek(true));
  cupBox.addEventListener("pointerleave", e => e.pointerType === "mouse" && peek(false));
  document.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse") peek(cupBox.contains(e.target));
  });
}
