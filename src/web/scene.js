/* 선택한 위치의 3D 주변 지도 */
const CAMERA = {
    solid: {
      far: { zoom: 11, pitch: 61, bearing: -18 },
      near: { zoom: 14.8, pitch: 58, bearing: -18 },
    },
    plane: {
      far: { zoom: 10.5, pitch: 0, bearing: 0 },
      near: { zoom: 15, pitch: 0, bearing: 0 },
    },
  },
  STEEPEST = 72,
  NEAREST = { far: 2200, near: 500 }, // 이보다 가까운 랜드마크는 깃발과 겹쳐 생략 (m)
  [LABEL_WIDTH, LABEL_TOP] = [110, 58], // 랜드마크 지점에서 이름표 끝까지 (px)
  PINS = [];
let scene = null,
  range = "far",
  tilt = "solid",
  photo = false,
  marks = [],
  flags = [],
  cafesShown = true;
const maps = () => [cupMap, scene].filter(Boolean);

function openScene() {
  if (page.classList.contains("flat")) return;
  if (!scene) {
    try {
      scene = createMap("scene", true, {
        center: [SELECTED.lon, SELECTED.lat],
        zoom: CAMERA[tilt][range].zoom - 1.6,
        pitch: 30,
        bearing: -50,
        minZoom: 8.5,
        maxZoom: 17.5,
        maxPitch: STEEPEST,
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
    scene.on("moveend", turnLabels);
    styled(scene, () => showCafes(cafesShown));
    pins();
  }
  scene.resize();
  focus(SELECTED);
}

/** 선택 위치로 이동하고 랜드마크와 거리 표시 */
function focus(r) {
  if (!scene) return;
  marks = nearby(r.x, r.y, NEAREST[range]).map((q, i) =>
    point(q.lon, q.lat, {
      icon: q.type,
      color: MARKS[q.type][0],
      order: i,
      side: "right",
      text: `${q.name}\n${q.type === "peak" ? `해발 ${integer(q.v)}m` : distance(q.d)}`,
    }),
  );
  flags = selection().map(q => point(q.lon, q.lat, { text: q === r ? `00${short(q)}00` : "000" }));
  const rings = [1, 3, 10].flatMap(km => {
    const circle = ring(r.x, r.y, km * 1000);
    return [line(circle), point(...circle[36], { name: `${km}km` })];
  });
  styled(scene, () => {
    scene.getSource("marks").setData(collect([...marks, ...flags]));
    scene.getSource("rings").setData(collect(rings));
  });
  scene.flyTo({ center: [r.lon, r.lat], ...CAMERA[tilt][range], duration: 1700 });
}

/** 지도와 위성, 입체와 평면에 맞는 층 표시 */
const dress = () =>
  styled(scene, () => {
    const show = (on, ...ids) =>
      ids.forEach(id => scene.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(photo, "photo");
    show(!photo, "edge", "road", "stream", "hills", "street");
    show(!photo && tilt === "solid", "building");
    show(!photo && tilt === "plane", "footprint");
  });

/** 입체와 평면 전환. 보던 자리는 그대로 */
function lay(next) {
  const { zoom, ...angle } = CAMERA[next][range],
    closer = zoom - CAMERA[tilt][range].zoom;
  tilt = next;
  dress();
  if (tilt === "solid") {
    scene.setMaxPitch(STEEPEST);
    scene.setTerrain(TERRAIN);
  }
  scene.easeTo({ ...angle, zoom: scene.getZoom() + closer, duration: 900 });
  scene.once("moveend", () => {
    if (tilt !== "plane") return;
    scene.setTerrain(null);
    scene.setMaxPitch(0);
  });
}

/** 이름표의 방향: 오른쪽 우선, 지도 끝이나 다른 표시에 걸리면 왼쪽. 단추 뒤의 랜드마크는 숨김 */
function turnLabels() {
  const map = $("#scene").getBoundingClientRect(),
    turn = $("#turn").getBoundingClientRect(),
    at = q => scene.project(q.geometry.coordinates),
    spots = marks.map(at),
    boxes = [
      ...spots.map(({ x, y }) => [x - 15, y - 58, x + 15, y - 30]),
      ...flags.map(at).map(({ x, y }) => [x - 75, y - 98, x + 75, y - 64]),
    ],
    hits = ([a, b, c, d], own) =>
      boxes.some(([e, f, g, h], k) => k !== own && a < g && e < c && b < h && f < d),
    sides = spots.map(({ x, y }, k) => {
      const edge = (map.top + y - LABEL_TOP < turn.bottom ? turn.left : map.right) - map.left;
      if (x > map.width) return "right";
      if (x >= edge) return "hidden";
      if (x >= edge - LABEL_WIDTH) return "left";
      const label = [x + 16, y - LABEL_TOP, x + LABEL_WIDTH, y - 30],
        mirrored = [x - LABEL_WIDTH, y - LABEL_TOP, x - 16, y - 30];
      return x > LABEL_WIDTH && hits(label, k) && !hits(mirrored, k) ? "left" : "right";
    });
  if (marks.every((q, k) => q.properties.side === sides[k])) return;
  marks.forEach((q, k) => (q.properties.side = sides[k]));
  styled(scene, () => scene.getSource("marks").setData(collect([...marks, ...flags])));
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
        select(r);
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
    photo = b.dataset.base === "photo";
    dress();
  });
  pick("#tilt", b => lay(b.dataset.tilt));
  back.innerHTML = icon("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7");
}

/** 점수 구간과 대형카페 표시 선택 */
function legend() {
  const box = $("#legend"),
    bands = [];
  const mark = () =>
    bands.forEach(([b, from]) => b.setAttribute("aria-pressed", from >= MIN_SCORE));
  const name = make("div");
  name.append(make("span", "평균 대비 개업 비율"), info("평균 대비 개업 비율"));
  box.append(name);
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
