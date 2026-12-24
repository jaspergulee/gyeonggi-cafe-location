const map = L.map("lmap", {
    preferCanvas: true,
    scrollWheelZoom: false,
    minZoom: 8,
    maxZoom: 18
  }).setView([37.56, 127.18], 10),
  HOME = [
    [37.56, 127.18], 10
  ],
  esri = n =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
map.on("click focus", () => map.scrollWheelZoom.enable());
map.on("mouseout", () => map.scrollWheelZoom.disable());
const CLOSE = 14,
  photo = o => L.tileLayer(esri("World_Imagery"), {
    maxZoom: 18,
    attribution: "사진 © Esri",
    ...o
  });
const BASE = {
  "일반 지도": L.layerGroup([L.tileLayer(esri("World_Street_Map"), {
    maxZoom: CLOSE - 1,
    attribution: "지도 © Esri, HERE, Garmin, © OpenStreetMap 기여자"
  }), photo({
    minZoom: CLOSE
  })]),
  "위성 사진": L.layerGroup([photo(), L.tileLayer(esri("Reference/World_Boundaries_and_Places"), {
    maxZoom: CLOSE - 1
  })])
};
BASE["일반 지도"].addTo(map);
L.control.layers(BASE, null, {
  collapsed: false
}).addTo(map);
L.control.scale({
  imperial: false
}).addTo(map);
const world = (lat, lon) => {
  const s = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * 256, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256];
};
const MAP_X = new Float64Array(POINTS),
  MAP_Y = new Float64Array(POINTS);
for (let i = 0; i < CELLS; i++) {
  const X = ROAD.g0[0] + (ROAD.gx[i] - .5) * CELL,
    Y = ROAD.g0[1] + (ROAD.gy[i] - .5) * CELL,
    [a, b, c] = [
      [X, Y],
      [X + CELL, Y],
      [X, Y + CELL]
    ].map(p => world(...TM.inv(...p)));
  for (let j = FIRST[i]; j < FIRST[i + 1]; j++) {
    const u = (ROAD.x[j] + .5) / 256,
      v = (ROAD.y[j] + .5) / 256;
    MAP_X[j] = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]);
    MAP_Y[j] = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
  }
}
const COLORS = ["#4a1486", "#7a3fc0", "#a47bdb", "#cdb6ec", "#b9b9b9"],
  POINTS_BY_BAND = BANDS.map(() => []);
for (let j = 0; j < POINTS; j++) {
  const p = ROAD.p[j] / 100,
    k = BANDS.findIndex(b => p >= b.from);
  POINTS_BY_BAND[k].push(j);
}
let MIN_SCORE = 75;
const Roads = L.GridLayer.extend({
  createTile(c) {
    const t = L.DomUtil.create("canvas"),
      s = this.getTileSize(),
      q = devicePixelRatio || 1;
    t.width = s.x * q;
    t.height = s.y * q;
    t.style.width = s.x + "px";
    t.style.height = s.y + "px";
    const g = t.getContext("2d");
    g.scale(q, q);
    g.strokeStyle = "#ffffffb0";
    g.lineWidth = 1;
    const z = 2 ** c.z,
      ox = c.x * s.x,
      oy = c.y * s.y,
      mpp = 40075016.7 * Math.cos(37.5 * Math.PI / 180) / 256 / z,
      d = Math.min(Math.max(62 / mpp, [1.5, 1.5, 1.7, 2.1, 2.7, 3.4][Math.max(0, Math.min(5, c
        .z - 7))]), 16),
      x0 = (ox - 9) / z,
      x1 = (ox + s.x + 9) / z,
      y0 = (oy - 9) / z,
      y1 = (oy + s.y + 9) / z;
    for (let k = BANDS.length - 1; k >= 0; k--) {
      const low = BANDS[k].from < 75;
      if (low ? c.z < 13 || MIN_SCORE > 75 : BANDS[k].from < MIN_SCORE) continue;
      g.fillStyle = COLORS[k];
      g.globalAlpha = low ? .55 : .9;
      const w = low ? d * .55 : d + (c.z < 12 && k === 0 ? .8 : 0),
        J = POINTS_BY_BAND[k];
      for (let i = 0; i < J.length; i++) {
        const j = J[i],
          x = MAP_X[j];
        if (x < x0 || x > x1) continue;
        const y = MAP_Y[j];
        if (y < y0 || y > y1) continue;
        if (d < 5) g.fillRect(x * z - ox - w / 2, y * z - oy - w / 2, w, w);
        else {
          g.beginPath();
          g.arc(x * z - ox, y * z - oy, w / 2, 0, 7);
          g.fill();
          if (!low) g.stroke();
        }
      }
    }
    return t;
  }
});
const roadLayer = new Roads({
    zIndex: 300
  }).addTo(map),
  cafeLayer = L.layerGroup().addTo(map),
  pinLayer = L.layerGroup().addTo(map),
  DOTS = [];
const dotSize = () => [2, 2, 2.3, 2.8, 3.6, 4.6, 5.6, 6.5][Math.max(0, Math.min(7, map.getZoom() -
  7))];
CAFES.x.forEach((x, i) => {
  const m = L.circleMarker(TM.inv(x, CAFES.y[i]), {
    radius: dotSize(),
    color: "#fff",
    weight: 1,
    fillColor: "#f06a1f",
    fillOpacity: CAFES.end[i] ? .45 : 1,
    opacity: CAFES.end[i] ? .6 : 1,
    bubblingMouseEvents: true
  }).bindTooltip(
    `${CAFES.year[i]}년 개업 · ${integer(CAFES.area[i])}㎡ · ${CAFES.end[i]?`${CAFES.end[i]}년 폐업`:"영업 중"}`);
  DOTS.push(m);
  m.addTo(cafeLayer);
});
map.on("zoomend", () => {
  const r = dotSize();
  DOTS.forEach(m => m.setRadius(r));
});
const nameLayer = L.layerGroup().addTo(map),
  VILLAGES = DATA.places.parcel.list.map(p => ({
    name: p[2],
    at: TM.inv(median(p[5]), median(p[6]))
  }));
const names = () => {
  nameLayer.clearLayers();
  if (map.getZoom() < CLOSE - 1) return;
  const b = map.getBounds();
  VILLAGES.forEach(r => {
    if (b.contains(r.at)) L.marker(r.at, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "ri",
        html: make("span", r.name),
        iconSize: null
      })
    }).addTo(nameLayer);
  });
};
map.on("moveend", names);
