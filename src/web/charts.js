const integer = v => Math.round(v).toLocaleString(),
  decimal = v => v.toFixed(1),
  percent = v => integer(v) + "%",
  distance = m =>
    m >= 1000
      ? decimal(m / 1000).replace(/\.0$/, "") + "km"
      : (m < 20 ? Math.round(m) : m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10) + "m";
const times = v => (v >= 1.95 ? integer(v) : decimal(v)) + "배",
  rankText = p =>
    p >= 50
      ? `상위 ${100 - p < 0.95 ? decimal(Math.max(0.1, 100 - p)) : Math.max(1, Math.round(100 - p))}%`
      : `하위 ${Math.max(1, Math.round(p))}%`;
const el = (t, a, g) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", t);
  for (const k in a) n.setAttribute(k, a[k]);
  g?.appendChild(n);
  return n;
};
const txt = (g, x, y, s, a = {}) => {
  const t = el(
    "text",
    {
      x,
      y,
      ...a,
    },
    g,
  );
  t.textContent = s;
  return t;
};
const tip = $("#tip"),
  hush = () => (tip.style.display = "none"),
  say = (e, rows) => {
    tip.className = "";
    tip.replaceChildren(
      ...rows.map(([b, s]) => {
        const d = make("div");
        if (b) d.append(make("b", b), " ");
        d.append(s);
        return d;
      }),
    );
    tip.style.display = "block";
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
    tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
  },
  hover = (n, rows) => {
    n.addEventListener("pointermove", e => say(e, rows));
    n.addEventListener("pointerleave", hush);
  };
const FIGURES = [];

/** 창 크기에 맞춰 다시 그리는 도표 */
function figure(id, name, sub, height, draw) {
  const host = $(id),
    cap = make("figcaption", name),
    box = make("div", null, "plot");
  cap.append(info(name));
  if (sub) cap.append(make("small", sub));
  host.replaceChildren(cap, box);
  const go = () => {
    const W = Math.max(box.clientWidth, 240),
      H = Math.max(box.clientHeight, height);
    box.replaceChildren();
    draw(
      el(
        "svg",
        {
          viewBox: `0 0 ${W} ${H}`,
          width: W,
          height: H,
          role: "img",
          "aria-label": name,
        },
        box,
      ),
      W,
      H,
    );
  };
  FIGURES.push(go);
}
const right = (g, x0, x1, y, h, fill) => {
  const r = Math.min(4, h / 2, Math.max(0, x1 - x0));
  if (x1 - x0 > 0.3)
    el(
      "path",
      {
        d: `M${x0},${y}H${x1 - r}Q${x1},${y} ${x1},${y + r}V${y + h - r}Q${x1},${y + h} ${x1 - r},${y + h}H${x0}Z`,
        fill,
        class: "grow-x",
      },
      g,
    );
};
const up = (g, x, w, y, y0, fill) => {
  const r = Math.min(4, w / 2, Math.max(0, y0 - y));
  if (y0 - y > 0.3)
    el(
      "path",
      {
        d: `M${x},${y0}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y0}Z`,
        fill,
        class: "grow-y",
      },
      g,
    );
};
const span = (g, x1, y1, x2, y2) =>
  [
    ["--paper", 4.5],
    ["--ink", 1.5],
  ].forEach(([c, w]) =>
    el(
      "line",
      {
        x1,
        y1,
        x2,
        y2,
        stroke: css(c),
        "stroke-width": w,
        "stroke-linecap": "round",
      },
      g,
    ),
  );
const dash = (g, x1, y1, x2, y2) =>
  el(
    "line",
    {
      x1,
      y1,
      x2,
      y2,
      stroke: css("--ink2"),
      "stroke-width": 1.2,
      "stroke-dasharray": "4 4",
    },
    g,
  );

/** 조건에 맞는 선택 위치 */
const chosen = test => selection().filter(r => r.kind === "ok" && test(r));
const chipWidth = list => list.length * 22 - 4;

function chips(g, x, y, list) {
  list.forEach((r, i) => {
    const n = PLACES.length > 1 ? PLACES.indexOf(r) + 1 : 0,
      box = el(
        "g",
        {
          transform: `translate(${x + i * 22},${y})`,
          class: "chip" + (r === SELECTED ? " on" : ""),
        },
        g,
      );
    el("rect", { width: 18, height: 18, rx: 4 }, box);
    if (n) txt(box, 9, 13.5, n, { "text-anchor": "middle" });
    else el("circle", { cx: 9, cy: 9, r: 3.5 }, box);
    hover(box, [
      ["", title(r)],
      [rankText(r.pct), "점수"],
    ]);
  });
}

const chipKey = (g, x, anchor = "start") => {
  if (!chosen(() => true).length) return;
  const t = txt(g, x, 13, "선택 위치", { "text-anchor": anchor }),
    b = t.getBBox();
  el("rect", { x: b.x - 20, y: 1, width: 14, height: 14, rx: 4, fill: css("--hot") }, g);
};

const CONDITIONS = {
  food: ["음식점 이력 부지 50m 이내", r => r.feat[0].m <= 50.5],
  cafe: ["카페 이력 부지 200m 이내", r => r.feat[1].m <= 200.5],
  road: ["주요 도로 50m 이내", r => r.feat[2].m <= 50.5],
  view: ["수변 조망 동네 상위 20%", r => r.view >= 80],
};

function drawConditions(g, W, H) {
  const rows = RESULTS.conditions.rows,
    top = 30,
    rh = (H - top) / rows.length,
    end = 78,
    sx = v => (v / 65) * (W - end);
  [
    ["--coffee", "대형카페"],
    ["--latte", "도로변 전체"],
  ].forEach(([c, t], i) => {
    el("rect", { x: i * 92, y: 2, width: 12, height: 12, rx: 3, fill: css(c) }, g);
    txt(g, 18 + i * 92, 13, t);
  });
  chipKey(g, 208);
  txt(g, W, 13, "배율", { "text-anchor": "end" });
  rows.forEach((q, i) => {
    const y = top + i * rh + Math.max(0, (rh - 60) / 2),
      [name, test] = CONDITIONS[q.key],
      label = txt(g, 0, y + 12, name, { class: "k" });
    [
      [q.open, "--coffee", 20, "v"],
      [q.road, "--latte", 38, ""],
    ].forEach(([v, c, dy, k]) => {
      right(g, 0, sx(v), y + dy, 15, css(c));
      txt(g, sx(v) + 8, y + dy + 12, percent(v), k ? { class: k } : {});
    });
    txt(g, W, y + 43, decimal(q.open / q.road) + "배", { "text-anchor": "end", class: "big" });
    hover(el("rect", { x: 0, y, width: W, height: 58, fill: "transparent" }, g), [
      ["", name],
      [percent(q.open), `대형카페 (90% ${integer(q.lo)}~${integer(q.hi)}%)`],
      [percent(q.road), "도로변 전체"],
    ]);
    chips(g, label.getBBox().width + 10, y - 2, chosen(test));
  });
}

function columns(g, W, H, rows, { mx, ref, refText, w = 0.72, m = { t: 26, b: 40 } }) {
  const bw = W / rows.length,
    y0 = H - m.b,
    sy = v => y0 - (v / mx) * (y0 - m.t),
    lift = y => (ref != null && y > sy(ref) - 4 && y < sy(ref) + 13 ? sy(ref) - 6 : y);
  el("line", { x1: 0, x2: W, y1: y0, y2: y0, stroke: css("--line") }, g);
  if (rows[0].has) chipKey(g, W, "end");
  rows.forEach((q, i) => {
    const cx = bw * (i + 0.5),
      b = Math.min(bw * w, 64);
    up(g, cx - b / 2, b, sy(q.v), y0, css(q.fill));
    if (q.lo != null) span(g, cx, sy(q.lo), cx, sy(q.hi));
    if (q.value !== false)
      txt(g, cx, lift(sy(q.hi ?? q.v) - 8), q.value ?? percent(q.v), {
        "text-anchor": "middle",
        ...(q.bold ? { class: "big" } : {}),
      });
    [q.label, q.sub].forEach(
      (s, k) =>
        s &&
        txt(g, cx, y0 + 18 + k * 17, s, {
          "text-anchor":
            i === 0 && q.edge ? "start" : i === rows.length - 1 && q.edge ? "end" : "middle",
          ...(q.edge ? { x: i ? W : 0 } : {}),
          ...(k === 0 && q.bold ? { class: "k" } : {}),
        }),
    );
    if (q.tip)
      hover(el("rect", { x: bw * i, y: 0, width: bw, height: y0, fill: "transparent" }, g), q.tip);
  });
  rows.forEach((q, i) => {
    const here = q.has ? chosen(q.has) : [],
      wide = chipWidth(here),
      x = Math.max(0, Math.min(W - wide, bw * (i + 0.5) - wide / 2)),
      top = lift(sy(q.hi ?? q.v) - 8) - (q.value === false ? 16 : 36);
    chips(g, x, y0 - 26 > sy(q.v) ? y0 - 24 : top, here);
  });
  if (ref != null) {
    dash(g, 0, sy(ref), W, sy(ref));
    txt(g, W, sy(ref) - 7, refText, {
      "text-anchor": "end",
      stroke: css("--paper"),
      "stroke-width": 4,
      "paint-order": "stroke",
    });
  }
}
const drawDeciles = (g, W, H) =>
  columns(
    g,
    W,
    H,
    RESULTS.deciles.map((v, i) => ({
      v,
      fill: i ? "--latte" : "--coffee",
      bold: !i,
      value: i < 3 ? percent(v) : false,
      has: r => Math.min(9, Math.floor((100 - r.pct) / 10)) === i,
      edge: i === 0 || i === 9,
      label: ["상위 10%", , , , , , , , , "하위 10%"][i],
      tip: [
        ["", `상위 ${i * 10}~${i * 10 + 10}%`],
        [percent(v), "신규 대형카페 비율"],
      ],
    })),
    {
      mx: chosen(() => true).length ? 70 : 62,
      ref: 10,
      refText: "무작위 10%",
      m: { t: 26, b: 28 },
    },
  );

const MODELS = [
  ["seoul", "서울 접근성"],
  ["cafes", "주변 카페 수"],
  ["grid", "격자 모델 (21개)"],
  ["spot", "입지 모델 (4개)"],
];

function drawModels(g, W, H) {
  const left = 118,
    end = 50,
    foot = 24,
    rh = (H - foot) / MODELS.length,
    sx = v => left + ((v - 50) / 50) * (W - left - end);
  [50, 75, 100].forEach(t => {
    el("line", { x1: sx(t), x2: sx(t), y1: 2, y2: H - foot, stroke: css("--line") }, g);
    txt(g, sx(t), H - 5, t, { "text-anchor": "middle" });
  });
  MODELS.forEach(([k, name], i) => {
    const [v, lo, hi] = RESULTS.models[k],
      y = (i + 0.5) * rh,
      on = i === 3;
    txt(g, left - 12, y + 5, name, { "text-anchor": "end", ...(on ? { class: "k" } : {}) });
    right(g, sx(50), sx(v), y - 13, 26, css(on ? "--coffee" : "--latte"));
    span(g, sx(lo), y, sx(hi), y);
    txt(g, sx(hi) + 9, y + 5, decimal(v), { class: on ? "big" : "v" });
    hover(el("rect", { x: 0, y: y - rh / 2, width: W, height: rh, fill: "transparent" }, g), [
      ["", name],
      [decimal(v) + "점", `(90% ${decimal(lo)}~${decimal(hi)})`],
    ]);
  });
}

const drawRetention = (g, W, H) =>
  columns(
    g,
    W,
    H,
    RESULTS.survival.bands.map((b, i) => ({
      v: b.y5[0],
      lo: b.y5[1],
      hi: b.y5[2],
      fill: i ? "--latte" : "--coffee",
      bold: true,
      has: r => (r.pct >= 95 ? 0 : r.pct >= 75 ? 1 : 2) === i,
      label: ["상위 5%", "상위 5~25%", "하위 75%"][i],
      sub: b.n + "곳",
      tip: [
        ["", `${["상위 5%", "상위 5~25%", "하위 75%"][i]} · ${b.n}곳`],
        [percent(b.y5[0]), `5년 유지율 (90% ${integer(b.y5[1])}~${integer(b.y5[2])}%)`],
      ],
    })),
    { mx: 100, w: 0.5 },
  );

function drawYearly(g, W, H) {
  const a = RESULTS.yearly.year.map((y, i) => [y, RESULTS.yearly.n[i]]).filter(q => q[0] >= 2008),
    mx = Math.max(...a.map(q => q[1])),
    top = a.findIndex(q => q[1] === mx);
  columns(
    g,
    W,
    H,
    a.map(([y, v], i) => ({
      v,
      fill: i === top ? "--coffee" : "--latte",
      value: i === top ? v + "곳" : false,
      bold: i === top,
      label: (y - 2008) % 6 === 0 ? String(y) : "",
      tip: [
        ["", y + "년"],
        [v + "곳", y === YEAR ? `(${SNAPSHOT} 기준)` : ""],
      ],
    })),
    { mx: mx * 1.04, w: 0.78, m: { t: 28, b: 28 } },
  );
}

/** 비율과 90% 구간, 기준선 1배 */
function drawRatio(g, W, H) {
  const rows = [
      ["대형카페", RESULTS.view.large, "--coffee"],
      ["소형카페", RESULTS.view.small, "--crema"],
    ],
    left = 78,
    end = 150,
    top = 6,
    foot = 24,
    rh = (H - top - foot) / 2,
    sx = v => left + ((v - 0.5) / 1.25) * (W - left - end);
  [0.5, 1, 1.5].forEach(t => {
    (t === 1
      ? dash
      : (...p) =>
          el("line", { x1: p[1], y1: p[2], x2: p[3], y2: p[4], stroke: css("--line") }, p[0]))(
      g,
      sx(t),
      top,
      sx(t),
      H - foot,
    );
    txt(g, sx(t), H - 5, t + "배", { "text-anchor": "middle" });
  });
  rows.forEach(([name, [v, lo, hi], c], i) => {
    const y = top + (i + 0.5) * rh;
    txt(g, left - 14, y + 5, name, { "text-anchor": "end", class: "k" });
    el(
      "line",
      {
        x1: sx(lo),
        x2: sx(hi),
        y1: y,
        y2: y,
        stroke: css(c),
        "stroke-width": 3,
        "stroke-linecap": "round",
      },
      g,
    );
    el(
      "circle",
      { cx: sx(v), cy: y, r: 8, fill: css(c), stroke: css("--paper"), "stroke-width": 2 },
      g,
    );
    const t = txt(g, W, y + 6, decimal(v) + "배", { "text-anchor": "end", class: "big" });
    txt(g, W - 62, y + 5, `90% ${decimal(lo)}~${decimal(hi)}`, { "text-anchor": "end" });
    hover(el("rect", { x: 0, y: y - rh / 2, width: W, height: rh, fill: "transparent" }, g), [
      ["", name],
      [decimal(v) + "배", `(90% ${decimal(lo)}~${decimal(hi)})`],
    ]);
  });
}

/** 면적 비례 정사각형 */
function drawSizes(g, W, H) {
  const { cafe, building, land } = RESULTS.sizes,
    side = H - 8,
    rows = [
      ["대지", land, "--milk"],
      ["건물", building, "--latte"],
      ["카페", cafe, "--coffee"],
    ];
  rows.forEach(([name, v, c], i) => {
    const s = side * Math.sqrt(v / land),
      y = 4 + (i * side) / 3 + side / 6;
    el(
      "rect",
      {
        x: 1,
        y: H - 4 - s,
        width: s,
        height: s,
        fill: css(c),
        stroke: css("--paper"),
        "stroke-width": 2,
        rx: 3,
      },
      g,
    );
    el(
      "rect",
      {
        x: side + 26,
        y: y - 8,
        width: 12,
        height: 12,
        rx: 3,
        fill: css(c),
        ...(i ? {} : { stroke: css("--ink2"), "stroke-width": 0.8 }),
      },
      g,
    );
    txt(g, side + 46, y + 3, name);
    txt(g, W, y + 4, "㎡", { "text-anchor": "end" });
    txt(g, W - 18, y + 5, integer(v), { "text-anchor": "end", class: "big" });
  });
}
