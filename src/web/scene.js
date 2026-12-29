/* 3D map around the chosen place */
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
  NEAREST = { far: 2200, near: 500 }, // closer landmarks would sit under the flag (m)
  LABEL_WIDTH = { ko: 110, en: 180 }, // from a landmark to the far end of its label (px)
  LABEL_TOP = 58,
  PINS = [];
let scene = null,
  range = "far",
  tilt = "solid",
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

/** Flies to the chosen place */
function focus(r) {
  if (!scene) return;
  signpost(r);
  scene.flyTo({ center: [r.lon, r.lat], ...CAMERA[tilt][range], duration: 1700 });
}

/** Landmarks and distance rings around the chosen place */
function signpost(r) {
  marks = nearby(r.x, r.y, NEAREST[range]).map((q, i) =>
    point(q.lon, q.lat, {
      icon: q.type,
      color: MARKS[q.type][0],
      order: i,
      side: "right",
      text: `${q.name}\n${q.type === "peak" ? word("height", { m: unit(integer(q.v), "m") }) : distance(q.d)}`,
    }),
  );
  flags = selection().map(q => point(q.lon, q.lat, { text: q === r ? `00${short(q)}00` : "000" }));
  const rings = [1, 3, 10].flatMap(km => {
    const circle = ring(r.x, r.y, km * 1000);
    return [line(circle), point(...circle[36], { name: unit(km, "km") })];
  });
  styled(scene, () => {
    scene.getSource("marks").setData(collect([...marks, ...flags]));
    scene.getSource("rings").setData(collect(rings));
  });
}

/** Layers for the 3D or the flat view */
const dress = () =>
  styled(scene, () => {
    const show = (on, ...ids) =>
      ids.forEach(id => scene.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(tilt === "solid", "building");
    show(tilt === "plane", "footprint");
  });

/** Switches between 3D and flat without moving away */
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

/** Labels go right of a landmark, or left at the map's edge or next to another mark.
    Landmarks behind the buttons are hidden */
function turnLabels() {
  const map = $("#scene").getBoundingClientRect(),
    reach = LABEL_WIDTH[LANG],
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
      if (x >= edge - reach && x > edge / 2) return "left";
      const label = [x + 16, y - LABEL_TOP, x + reach, y - 30],
        mirrored = [x - reach, y - LABEL_TOP, x - 16, y - 30];
      return x > reach && hits(label, k) && !hits(mirrored, k) ? "left" : "right";
    });
  if (marks.every((q, k) => q.properties.side === sides[k])) return;
  marks.forEach((q, k) => (q.properties.side = sides[k]));
  styled(scene, () => scene.getSource("marks").setData(collect([...marks, ...flags])));
}

/** Pins on both maps. On the 3D map they are flags that can be dragged */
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
      e.setAttribute("aria-label", title(r));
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

/** Scores the place a pin was dragged to */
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
    ["zoom_in", "M5 12h14M12 5v14", () => scene.zoomIn()],
    ["zoom_out", "M5 12h14", () => scene.zoomOut()],
    ["turn_left", "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5", () => turn(45)],
    ["turn_right", "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5", () => turn(-45)],
  ];
  const label = (b, name) => {
    b.title = word(name);
    b.setAttribute("aria-label", word(name));
  };
  $("#turn").replaceChildren(
    ...buttons.map(([name, d, run]) => {
      const b = html("button", icon(d));
      b.type = "button";
      b.onclick = () => scene && run();
      label(b, name);
      return b;
    }),
  );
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
  pick("#tilt", b => lay(b.dataset.tilt));
  back.innerHTML = icon("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7");
  label(back, "enlarge");
}

/** Buttons for the score bands and the large cafes */
function legend() {
  const box = $("#legend"),
    bands = [];
  const mark = () =>
    bands.forEach(([b, from]) => b.setAttribute("aria-pressed", from >= MIN_SCORE));
  const name = make("div");
  name.append(make("span", word("lift_short")), info(word("lift")));
  box.replaceChildren(name);
  BANDS.slice(0, COLORS.length).forEach(({ from, lift }, i) => {
    const b = make("button"),
      dot = make("i"),
      label = i ? `${100 - BANDS[i - 1].from}–${100 - from}%` : word("top", { p: 100 - from });
    b.type = "button";
    dot.style.background = COLORS[i];
    b.append(dot, make("b", label), make("small", times(lift)));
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
  cafes.append(make("i", null, "open"), word("open"), make("i", null, "shut"), word("closed"));
  cafes.setAttribute("aria-label", word("show_cafes"));
  cafes.setAttribute("aria-pressed", cafesShown);
  cafes.onclick = () => {
    showCafes(!cafesShown);
    cafes.setAttribute("aria-pressed", cafesShown);
  };
  box.append(cafes);
}
