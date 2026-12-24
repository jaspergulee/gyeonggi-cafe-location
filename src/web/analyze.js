const REACH = 300,
  FEATURES = ["food", "cafe", "road"];
const FARTHER_SHARE = Object.fromEntries(
  FEATURES.map(k => {
    const h = new Float64Array(257);
    for (let i = 0; i < POINTS; i++) h[ROAD[k][i]]++;
    let far = POINTS;
    return [
      k,
      Array.from(h.subarray(0, 256), v => {
        far -= v;
        return ((far + v / 2) / POINTS) * 100;
      }),
    ];
  }),
);
const spot = (c, j) => [
  ROAD.g0[0] + (ROAD.gx[c] - 0.5 + (ROAD.x[j] + 0.5) / 256) * CELL,
  ROAD.g0[1] + (ROAD.gy[c] - 0.5 + (ROAD.y[j] + 0.5) / 256) * CELL,
];
const meters = (k, j) => Math.expm1(ROAD[k][j] * ROAD.step);

function pointsNear(x, y, r) {
  const out = [],
    [a, b] = ROAD.g0,
    lo = (v, o) => Math.floor((v - r - o) / CELL + 0.5),
    hi = (v, o) => Math.floor((v + r - o) / CELL + 0.5);
  for (let gy = Math.max(0, lo(y, b)); gy <= Math.min(GRID_HEIGHT - 1, hi(y, b)); gy++)
    for (let gx = Math.max(0, lo(x, a)); gx <= Math.min(GRID_WIDTH - 1, hi(x, a)); gx++) {
      const c = GRID[gy * GRID_WIDTH + gx];
      if (c < 0) continue;
      for (let j = FIRST[c]; j < FIRST[c + 1]; j++) {
        const [px, py] = spot(c, j),
          d = Math.hypot(px - x, py - y);
        if (d <= r)
          out.push({
            j,
            d,
            x: px,
            y: py,
            cell: c,
          });
      }
    }
  return out;
}

function analyze({ lat, lon, name }) {
  const [x, y] = TM.fwd(lat, lon),
    r = {
      lat,
      lon,
      name,
      x,
      y,
    },
    near = pointsNear(x, y, ROAD.near),
    me = near.reduce((a, p) => (!a || p.d < a.d ? p : a), null);
  let apt = Infinity;
  for (let i = 0; i < APARTMENTS.x.length; i++) {
    const d = Math.hypot(APARTMENTS.x[i] - x, APARTMENTS.y[i] - y);
    if (d < apt) apt = d;
  }
  r.apt = apt;
  r.kind = apt <= DATA.walk ? "walk" : !me ? "out" : me.d > REACH ? "far" : "ok";
  if (me) r.where = whereIs(x, y, NAMES[ROAD.town[me.j]]);
  const since = YEAR - 2,
    big = CAFES.x.map((v, i) => i).filter(i => Math.hypot(CAFES.x[i] - x, CAFES.y[i] - y) <= 3000);
  r.big = {
    since,
    on: big.filter(i => !CAFES.end[i]).length,
    open: big.filter(i => CAFES.year[i] >= since).length,
    close: big.filter(i => CAFES.end[i] >= since).length,
  };
  if (r.kind === "far")
    r.next = {
      d: me.d,
      pct: ROAD.p[me.j] / 100,
    };
  if (r.kind !== "ok") return r;
  const p = ROAD.p[me.j];
  r.off = me.d;
  r.px = me.x;
  r.py = me.y;
  r.pct = p / 100;
  r.band = bandOf(r.pct);
  r.near =
    (near.reduce((s, q) => s + (ROAD.p[q.j] < p ? 1 : ROAD.p[q.j] === p ? 0.5 : 0), 0) /
      near.length) *
    100;
  r.nNear = near.length;
  r.feat = FEATURES.map(k => ({
    k,
    m: meters(k, me.j),
    rank: FARTHER_SHARE[k][ROAD[k][me.j]],
  }));
  r.view = ROAD.view[me.j] === 255 ? null : (ROAD.view[me.j] / 254) * 100;
  return r;
}
