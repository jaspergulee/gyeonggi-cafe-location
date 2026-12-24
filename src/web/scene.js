/* 선택한 위치의 3D 주변 지도 */
const RANGES = { far: { zoom: 11, pitch: 61 }, near: { zoom: 14.8, pitch: 58 } },
  NEAREST = { far: 2200, near: 500 }, // 이보다 가까운 랜드마크는 깃발과 겹쳐 생략 (m)
  PINS = [];
let scene = null,
  range = "far",
  overlay = null,
  cafesShown = true;
const maps = () => [cupMap, scene].filter(Boolean);

function openScene() {
  if (page.classList.contains("flat")) return;
  if (!scene) {
    try {
      scene = createMap("scene", true, {
        center: [SELECTED.lon, SELECTED.lat],
        zoom: RANGES[range].zoom - 1.6,
        pitch: 30,
        bearing: -50,
        minZoom: 8.5,
        maxZoom: 17.5,
        maxPitch: 72,
        maxBounds: [
          [125.6, 36.2],
          [128.6, 39],
        ],
        canvasContextAttributes: { antialias: true },
      });
    } catch {
      return flat();
    }
    scene.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");
    scene.on("click", e => go({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
    scene.on("move", outline);
    styled(scene, () => showCafes(cafesShown));
  }
  scene.resize();
  focus(SELECTED);
}

/** 선택 위치로 이동하고 랜드마크와 거리 표시 */
function focus(r) {
  if (!scene) return;
  const marks = nearby(r.x, r.y, NEAREST[range]).map((q, i) =>
      point(q.lon, q.lat, {
        icon: q.type,
        color: MARKS[q.type][0],
        order: i,
        text: `${q.name}\n${q.type === "peak" ? `해발 ${integer(q.v)}m` : distance(q.d)}`,
      }),
    ),
    flags = selection().map(q =>
      point(q.lon, q.lat, { text: q === r ? `00${short(q)}00` : "000" }),
    ),
    rings = [1, 3, 10].flatMap(km => {
      const circle = ring(r.x, r.y, km * 1000);
      return [line(circle), point(...circle[36], { name: `${km}km` })];
    });
  styled(scene, () => {
    scene.getSource("marks").setData(collect([...marks, ...flags]));
    scene.getSource("rings").setData(collect(rings));
  });
  scene.flyTo({ center: [r.lon, r.lat], ...RANGES[range], bearing: -18, duration: 1700 });
  outline();
}

/** 3D 지도에 보이는 범위를 축소 지도에 표시 */
function outline() {
  overlay?.remove();
  if (!scene || view() !== "site") return;
  const { clientWidth: w, clientHeight: h } = $("#scene"),
    { lng, lat } = scene.getCenter(),
    [x, y] = TM.fwd(lat, lng),
    p = (scene.getPitch() * Math.PI) / 180,
    b = (scene.getBearing() * Math.PI) / 180,
    f = h * 1.5,
    meter = EARTH / 512 / 2 ** scene.getZoom();
  const corner = ([u, v]) => {
    const t = (f * Math.cos(p)) / Math.max(f * Math.cos(p) - v * Math.sin(p), f * 0.12),
      side = t * u * meter,
      ahead = (t * (f * Math.sin(p) + v * Math.cos(p)) - f * Math.sin(p)) * meter,
      [la, lo] = TM.inv(
        x + side * Math.cos(b) + ahead * Math.sin(b),
        y - side * Math.sin(b) + ahead * Math.cos(b),
      ),
      q = cupMap.project([lo, la]);
    return `${q.x},${q.y}`;
  };
  const corners = [
    [-w / 2, h / 2],
    [w / 2, h / 2],
    [w / 2, -h / 2],
    [-w / 2, -h / 2],
  ];
  overlay = el("polygon", { points: corners.map(corner).join(" ") }, lens);
}

/** 두 지도의 핀. 3D 지도에서는 이동 가능한 깃발 */
function pins() {
  PINS.splice(0).forEach(m => m.remove());
  for (const map of maps())
    for (const r of selection()) {
      const i = PLACES.indexOf(r),
        solid = map === scene,
        e = make("button", null, "pin");
      e.classList.toggle("no", i >= 0);
      e.classList.toggle("on", r === SELECTED);
      e.classList.toggle("flag", solid);
      e.type = "button";
      e.title = title(r);
      e.append(make("i", PLACES.length > 1 && i >= 0 ? i + 1 : ""));
      if (solid) e.append(make("span", r === SELECTED ? short(r) : ""));
      e.onclick = event => {
        event.stopPropagation();
        choose(r);
        show("site");
      };
      const marker = new maplibregl.Marker({
        element: e,
        anchor: solid ? "bottom" : "center",
        draggable: solid,
        opacityWhenCovered: 1,
      });
      marker.setLngLat([r.lon, r.lat]).addTo(map);
      if (solid) marker.on("dragend", () => move(i, marker.getLngLat()));
      PINS.push(marker);
    }
}

/** 옮긴 핀의 위치로 다시 계산 */
function move(i, { lat, lng }) {
  const r = analyze({ lat, lon: lng });
  if (i >= 0) PLACES[i] = r;
  SELECTED = r;
  table();
  choose(r);
}

function showCafes(on) {
  cafesShown = on;
  const visibility = on ? "visible" : "none";
  for (const map of maps())
    styled(map, () => {
      for (const id of ["cafe", "cafe-cup"]) map.setLayoutProperty(id, "visibility", visibility);
    });
}

const icon = d =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

function controls() {
  const turn = degrees => scene.rotateTo(scene.getBearing() + degrees);
  const buttons = [
    ["가까이", "M5 12h14M12 5v14", () => scene.zoomIn()],
    ["멀리", "M5 12h14", () => scene.zoomOut()],
    ["왼쪽으로 회전", "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5", () => turn(45)],
    [
      "오른쪽으로 회전",
      "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5",
      () => turn(-45),
    ],
  ];
  for (const [name, d, run] of buttons) {
    const b = html("button", icon(d));
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.onclick = () => scene && run();
    $("#turn").append(b);
  }
  const pick = (box, run) => {
    $(box).onclick = e => {
      const b = e.target.closest("button");
      if (!b || !scene) return;
      for (const q of $(box).children) {
        q.classList.toggle("on", q === b);
        q.setAttribute("aria-pressed", q === b);
      }
      run(b);
    };
  };
  pick("#range", b => {
    range = b.dataset.range;
    focus(SELECTED);
  });
  pick("#base", b => {
    const photo = b.dataset.base === "photo";
    scene.setLayoutProperty("photo", "visibility", photo ? "visible" : "none");
    for (const id of ["edge", "road", "stream", "building", "hills", "street"])
      scene.setLayoutProperty(id, "visibility", photo ? "none" : "visible");
  });
  $(".grow").innerHTML = icon("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7");
}

/** 점수 구간과 대형카페 표시 선택 */
function legend() {
  const box = $("#legend"),
    bands = [];
  const mark = () =>
    bands.forEach(([b, from]) => b.setAttribute("aria-pressed", from >= MIN_SCORE));
  box.append(make("span", "평균 대비 개업 비율"));
  BANDS.slice(0, COLORS.length).forEach(({ from, label, lift }, i) => {
    const b = make("button"),
      dot = make("i");
    b.type = "button";
    dot.style.background = COLORS[i];
    b.append(dot, make("b", label.replace("~", "–")), make("small", times(lift)));
    b.onclick = () => {
      MIN_SCORE = from;
      mark();
      for (const map of maps()) styled(map, () => map.getSource("score").setTiles(scoreUrl()));
    };
    bands.push([b, from]);
    box.append(b);
  });
  mark();
  const cafes = make("button", null, "cafes");
  cafes.type = "button";
  cafes.append(make("i", null, "open"), "영업", make("i", null, "shut"), "폐업");
  cafes.setAttribute("aria-label", "대형카페 표시");
  cafes.setAttribute("aria-pressed", true);
  cafes.onclick = () => {
    showCafes(!cafesShown);
    cafes.setAttribute("aria-pressed", cafesShown);
  };
  box.append(cafes);
}
