/* Score tiles, icons and nearby landmarks */
const TILE = 256;
const world = (lat, lon) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * TILE, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE];
};
const MAP_X = new Float64Array(POINTS),
  MAP_Y = new Float64Array(POINTS),
  BINS = COLORS.map(() => new Map()),
  BIN = 11;
for (let i = 0; i < CELLS; i++) {
  const X = ROAD.g0[0] + (ROAD.gx[i] - 0.5) * CELL,
    Y = ROAD.g0[1] + (ROAD.gy[i] - 0.5) * CELL,
    [a, b, c] = [
      [X, Y],
      [X + CELL, Y],
      [X, Y + CELL],
    ].map(p => world(...TM.inv(...p)));
  for (let j = FIRST[i]; j < FIRST[i + 1]; j++) {
    const u = (ROAD.x[j] + 0.5) / 256,
      v = (ROAD.y[j] + 0.5) / 256,
      x = (MAP_X[j] = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])),
      y = (MAP_Y[j] = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])),
      band = BINS[BANDS.findIndex(q => ROAD.p[j] / 100 >= q.from)],
      key = Math.floor((x * 2 ** BIN) / TILE) * 4096 + Math.floor((y * 2 ** BIN) / TILE);
    if (band) band.has(key) ? band.get(key).push(j) : band.set(key, [j]);
  }
}
let MIN_SCORE = 75;

/** One map tile of roadside scores */
function scoreTile(min, z, x, y) {
  const size = TILE * 2,
    canvas =
      typeof OffscreenCanvas === "undefined" ? make("canvas") : new OffscreenCanvas(size, size);
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d"),
    scale = 2 ** z,
    meter = (40075016.7 * Math.cos((37.5 * Math.PI) / 180)) / TILE / scale,
    d = Math.min(
      18,
      Math.max(37 / meter, [1, 1.5, 1.8, 2.3, 3, 3.8][Math.max(0, Math.min(5, z - 8))]),
    ),
    pad = 10,
    [x0, x1] = [(x * TILE - pad) / scale, ((x + 1) * TILE + pad) / scale],
    [y0, y1] = [(y * TILE - pad) / scale, ((y + 1) * TILE + pad) / scale],
    cell = v => Math.floor((v * 2 ** BIN) / TILE);
  g.scale(2, 2);
  for (let k = COLORS.length - 1; k >= 0; k--) {
    if (BANDS[k].from < min) continue;
    g.fillStyle = COLORS[k];
    const w = d + (k || z > 11 ? 0 : z > 8 ? 0.7 : 0.4);
    const dot = j => {
      const u = MAP_X[j],
        v = MAP_Y[j];
      if (u < x0 || u > x1 || v < y0 || v > y1) return;
      if (d < 4)
        return g.fillRect(u * scale - x * TILE - w / 2, v * scale - y * TILE - w / 2, w, w);
      g.beginPath();
      g.arc(u * scale - x * TILE, v * scale - y * TILE, w / 2, 0, 7);
      g.fill();
    };
    if (z < BIN - 1) BINS[k].forEach(list => list.forEach(dot));
    else
      for (let a = cell(x0); a <= cell(x1); a++)
        for (let b = cell(y0); b <= cell(y1); b++) BINS[k].get(a * 4096 + b)?.forEach(dot);
  }
  return canvas;
}
maplibregl.addProtocol("score", async ({ url }) => ({
  data: await createImageBitmap(scoreTile(...url.slice(8).split("/").map(Number))),
}));
const scoreUrl = () => [`score://${MIN_SCORE}/{z}/{x}/{y}`];

const CAFE_POINTS = collect(
  CAFES.x.map((x, i) => {
    const [lat, lon] = TM.inv(x, CAFES.y[i]);
    return point(lon, lat, { i, open: CAFES.end[i] ? 0 : 1 });
  }),
);

const paint = (width, height, draw) => {
  const c = make("canvas"),
    g = c.getContext("2d");
  c.width = width * 2;
  c.height = height * 2;
  g.scale(2, 2);
  draw(g);
  return g.getImageData(0, 0, c.width, c.height);
};
const disc = (g, x, y, r, fill) => {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = fill;
  g.fill();
};
const cupIcon = full =>
  paint(30, 26, g => {
    g.lineCap = "round";
    g.shadowColor = "#0005";
    g.shadowBlur = 5;
    g.shadowOffsetY = 1.5;
    g.lineWidth = 4;
    g.strokeStyle = "#fff";
    g.beginPath();
    g.moveTo(18, 13);
    g.lineTo(26, 13);
    g.stroke();
    disc(g, 13, 13, 10, "#fff");
    g.shadowColor = "transparent";
    disc(g, 13, 13, 7, full ? "#6b3d25" : "#e9dfd2");
    if (full) {
      g.strokeStyle = "#d99a62";
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(13, 13, 6.3, 0, 7);
      g.stroke();
    }
  });
const MARKS = {
  sight: ["#a8481c", "M2 22h20M4 22V10l8-6 8 6v12M9 22v-6h6v6"],
  station: [
    "#2a5b8c",
    "M8 3h8a3 3 0 0 1 3 3v8a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V6a3 3 0 0 1 3-3zM5 11h14M8 18l-2 4M16 18l2 4M9 14.5h.01M15 14.5h.01",
  ],
  ic: ["#4d5560", "M7 22 10 2M17 22 14 2M12 5v2M12 11v2M12 17v2"],
  lake: [
    "#24759f",
    "M2 7q2.5 2 5 0t5 0 5 0 5 0M2 13q2.5 2 5 0t5 0 5 0 5 0M2 19q2.5 2 5 0t5 0 5 0 5 0",
  ],
  peak: ["#3f6b38", "M2 21 9 5l4.5 8L16 9l6 12z"],
};
const flagIcon = ([color, path]) =>
  paint(26, 60, g => {
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(13, 24);
    g.lineTo(13, 57);
    g.stroke();
    disc(g, 13, 57, 2.6, color);
    disc(g, 13, 13, 12.5, "#fff");
    disc(g, 13, 13, 11, color);
    g.translate(6.2, 6.2);
    g.scale(0.565, 0.565);
    g.lineWidth = 2.3;
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = "#fff";
    g.stroke(new Path2D(path));
  });

function createMap(container, solid, options) {
  const map = new maplibregl.Map({
    container,
    style: solid ? sceneStyle() : cupStyle(),
    localIdeographFontFamily: false,
    attributionControl: false,
    renderWorldCopies: false,
    fadeDuration: 120,
    ...options,
  });
  nameMap(map, solid);
  map.on("error", () => {});
  map.on("styleimagemissing", ({ id }) => {
    const image =
      id === "cup-full"
        ? cupIcon(true)
        : id === "cup-empty"
          ? cupIcon(false)
          : MARKS[id] && flagIcon(MARKS[id]);
    if (image && !map.hasImage(id)) map.addImage(id, image, { pixelRatio: 2 });
  });
  for (const layer of ["cafe", "cafe-cup"]) {
    map.on("mousemove", layer, e => {
      const { i } = e.features[0].properties,
        to = CAFES.end[i],
        area = unit(integer(CAFES.area[i]), word("sqm"));
      e.cafe = true;
      say(e.originalEvent, [
        ["", word(to ? "cafe_closed" : "cafe_open", { from: CAFES.year[i], to, area })],
      ]);
    });
    map.on("mouseleave", layer, hush);
  }
  return map;
}

/** Title and place names of a map in the page's language */
function nameMap(map, solid) {
  map.getCanvas().setAttribute("aria-label", word(solid ? "site_map" : "score_map"));
  styled(map, () => {
    for (const id of NAMED)
      if (map.getLayer(id)) map.setLayoutProperty(id, "text-field", placeName());
  });
}

const ring = (x, y, r) =>
  Array.from({ length: 73 }, (_, i) => {
    const a = (i / 36) * Math.PI,
      [lat, lon] = TM.inv(x + r * Math.sin(a), y + r * Math.cos(a));
    return [lon, lat];
  });
for (const list of Object.values(ART.landmarks))
  for (const q of list) q.push(...TM.fwd(q[2], q[1]));

/** Close and well-known places of each kind */
function nearby(x, y, from = 0) {
  const rule = {
    station: [16e3, 2, (v, d) => -d],
    ic: [16e3, 2, (v, d) => -d],
    sight: [15e3, 5, (v, d) => Math.log10(v + 2e4) - 2.9 - d / 7e3],
    lake: [12e3, 2, (v, d) => Math.log10(v) - d / 6e3],
    peak: [11e3, 4, (v, d) => v / 400 - d / 5e3],
  };
  return Object.entries(rule)
    .flatMap(([type, [far, count, value]]) =>
      ART.landmarks[type]
        .map(([name, lon, lat, v, a, b]) => ({
          type,
          name: landmarkName(name, type),
          lon,
          lat,
          v,
          d: Math.hypot(a - x, b - y),
        }))
        .filter(q => q.d < far && q.d >= from)
        .map(q => ({ ...q, s: value(q.v, q.d) }))
        .sort((p, q) => q.s - p.s)
        .slice(0, count),
    )
    .sort((p, q) => p.d - q.d);
}
