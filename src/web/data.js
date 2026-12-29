for (const [family, source, weight] of [
  ["Title", "title", "400"],
  ["Body", "body", "400 900"],
  ["Map Medium", "body", "400 900"],
  ["Map Bold", "body", "400 900"],
])
  document.fonts.add(new FontFace(family, `url(${ART[source]}) format("woff2")`, { weight }));
const $ = s => document.querySelector(s),
  RESULTS = DATA.res,
  ROAD = DATA.road,
  CAFES = DATA.cafes,
  LAST_DAY = new Date(RESULTS.snapshot),
  YEAR = LAST_DAY.getUTCFullYear(),
  lastDay = () =>
    LAST_DAY.toLocaleDateString(LANG, { month: "short", day: "numeric", timeZone: "UTC" });
const make = (t, s, c) => {
  const e = document.createElement(t);
  if (s != null) e.textContent = s;
  if (c) e.className = c;
  return e;
};
const html = (t, s, c) => {
  const e = make(t, null, c);
  e.innerHTML = s;
  return e;
};
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const b64 = (s, T) => {
  const b = atob(s),
    u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new T(u.buffer);
};
const STEP = 2.5,
  CELL = 300,
  unpack = q => ({
    x: Float64Array.from(b64(q.x, Uint16Array), v => q.o[0] + v * STEP),
    y: Float64Array.from(b64(q.y, Uint16Array), v => q.o[1] + v * STEP),
  });
for (const k of ["gx", "gy", "p"]) ROAD[k] = b64(ROAD[k], Uint16Array);
for (const k of ["n", "x", "y", "town", "food", "cafe", "road", "view"])
  ROAD[k] = b64(ROAD[k], Uint8Array);
const CELLS = ROAD.gx.length,
  FIRST = new Uint32Array(CELLS + 1);
for (let i = 0; i < CELLS; i++) FIRST[i + 1] = FIRST[i] + ROAD.n[i];
const POINTS = FIRST[CELLS],
  GRID_WIDTH = Math.max(...ROAD.gx) + 1,
  GRID_HEIGHT = Math.max(...ROAD.gy) + 1,
  GRID = new Int32Array(GRID_WIDTH * GRID_HEIGHT).fill(-1);
for (let i = 0; i < CELLS; i++) GRID[ROAD.gy[i] * GRID_WIDTH + ROAD.gx[i]] = i;
const APARTMENTS = unpack(DATA.apt),
  BANDS = RESULTS.bands,
  bandOf = p => BANDS.find(b => p >= b.from),
  NAMES = ROAD.names;

const TM = (() => {
  const a = 6378137,
    f = 1 / 298.257222101,
    n = f / (2 - f),
    A = (a / (1 + n)) * (1 + (n * n) / 4 + n ** 4 / 64),
    r = Math.PI / 180,
    L0 = 127 * r,
    e = (2 * Math.sqrt(n)) / (1 + n);
  const al = [
      n / 2 - (2 / 3) * n * n + (5 / 16) * n ** 3,
      (13 / 48) * n * n - (3 / 5) * n ** 3,
      (61 / 240) * n ** 3,
    ],
    be = [
      n / 2 - (2 / 3) * n * n + (37 / 96) * n ** 3,
      (n * n) / 48 + n ** 3 / 15,
      (17 / 480) * n ** 3,
    ],
    de = [
      2 * n - (2 / 3) * n * n - 2 * n ** 3,
      (7 / 3) * n * n - (8 / 5) * n ** 3,
      (56 / 15) * n ** 3,
    ];
  const raw = (lat, lon) => {
    const p = Math.sin(lat * r),
      l = lon * r - L0,
      t = Math.sinh(Math.atanh(p) - e * Math.atanh(e * p)),
      x = Math.atan2(t, Math.cos(l)),
      y = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
    let u = x,
      v = y;
    al.forEach((c, i) => {
      const k = 2 * (i + 1);
      u += c * Math.sin(k * x) * Math.cosh(k * y);
      v += c * Math.cos(k * x) * Math.sinh(k * y);
    });
    return [v * A, u * A];
  };
  const N0 = raw(38, 127)[1];
  return {
    fwd: (lat, lon) => {
      const [x, y] = raw(lat, lon);
      return [2e5 + x, 6e5 + y - N0];
    },
    inv: (X, Y) => {
      const x = (Y - 6e5 + N0) / A,
        y = (X - 2e5) / A;
      let u = x,
        v = y;
      be.forEach((c, i) => {
        const k = 2 * (i + 1);
        u -= c * Math.sin(k * x) * Math.cosh(k * y);
        v -= c * Math.cos(k * x) * Math.sinh(k * y);
      });
      const q = Math.asin(Math.sin(u) / Math.cosh(v));
      let lat = q;
      de.forEach((c, i) => (lat += c * Math.sin(2 * (i + 1) * q)));
      return [lat / r, 127 + Math.atan2(Math.sinh(v), Math.cos(u)) / r];
    },
  };
})();
