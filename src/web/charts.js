const integer = v => Math.round(v).toLocaleString(),
  decimal = v => v.toFixed(1),
  percent = v => integer(v) + "%",
  distance = m => m >= 1000 ? decimal(m / 1000).replace(/\.0$/, "") + "km" : (m < 20 ? Math.round(m) : m <
    100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10) + "m";
const times = v => (v >= 1.95 ? integer(v) : decimal(v)) + "배",
  rankText = p => p >= 50 ? `상위 ${100-p<.95?decimal(Math.max(.1,100-p)):Math.max(1,Math.round(100-p))}%` :
  `하위 ${Math.max(1,Math.round(p))}%`;
const el = (t, a, g) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", t);
  for (const k in a) n.setAttribute(k, a[k]);
  g?.appendChild(n);
  return n;
};
const txt = (g, x, y, s, a = {}) => {
  const t = el("text", {
    x,
    y,
    ...a
  }, g);
  t.textContent = s;
  return t;
};
const tip = $("#tip"),
  hover = (n, rows) => {
    n.addEventListener("pointermove", e => {
      tip.replaceChildren(...rows.map(([b, s]) => {
        const d = make("div");
        if (b) d.append(make("b", b), " ");
        d.append(s);
        return d;
      }));
      tip.style.display = "block";
      tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
      tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
    });
    n.addEventListener("pointerleave", () => tip.style.display = "none");
  };
const FIGURES = [];

function figure(id, title, note, H, draw) {
  const host = $(id),
    cap = make("figcaption", title);
  if (note) cap.append(make("small", note));
  host.replaceChildren(cap);
  const box = make("div");
  host.append(box);
  const go = () => {
    const W = Math.max(box.clientWidth, 280),
      h = typeof H === "function" ? H(W) : H;
    box.replaceChildren();
    draw(el("svg", {
      viewBox: `0 0 ${W} ${h}`,
      role: "img",
      "aria-label": title
    }, box), W, h);
  };
  FIGURES.push(go);
  go();
}
const right = (g, x0, x1, y, h, fill) => {
  const r = Math.min(4, h / 2, Math.max(0, x1 - x0));
  if (x1 - x0 > .3) el("path", {
    d: `M${x0},${y}H${x1-r}Q${x1},${y} ${x1},${y+r}V${y+h-r}Q${x1},${y+h} ${x1-r},${y+h}H${x0}Z`,
    fill
  }, g);
};
const up = (g, x, w, y, y0, fill) => {
  const r = Math.min(4, w / 2, Math.max(0, y0 - y));
  if (y0 - y > .3) el("path", {
    d: `M${x},${y0}V${y+r}Q${x},${y} ${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y0}Z`,
    fill
  }, g);
};
const span = (g, x1, y1, x2, y2) => [
  ["--card", 4],
  ["--ink2", 1.4]
].forEach(([c, w]) => el("line", {
  x1,
  y1,
  x2,
  y2,
  stroke: css(c),
  "stroke-width": w,
  "stroke-linecap": "round"
}, g));
const dash = (g, x1, y1, x2, y2) => el("line", {
  x1,
  y1,
  x2,
  y2,
  stroke: css("--ink2"),
  "stroke-width": 1.3,
  "stroke-dasharray": "5 4"
}, g);

const CONDITIONS = {
  food: "음식점 이력 부지 50m 이내",
  cafe: "카페 이력 부지 200m 이내",
  road: "주요 도로 50m 이내",
  view: "수변 조망 동네 상위 20%"
};

function drawConditions(g, W) {
  const rows = RESULTS.conditions.rows.map(q => ({
      ...q,
      ko: CONDITIONS[q.key]
    })),
    top = 34,
    rh = 66,
    x0 = 2,
    r = 74,
    mx = 65,
    sx = v => x0 + v / mx * (W - x0 - r);
  [
    ["--open", "대형카페"],
    ["--quiet", "도로변 전체"]
  ].forEach(([c, t], i) => {
    el("rect", {
      x: x0 + i * 158,
      y: 3,
      width: 12,
      height: 12,
      rx: 3,
      fill: css(c)
    }, g);
    txt(g, x0 + 18 + i * 158, 14, t);
  });
  txt(g, W, 14, "배율", {
    "text-anchor": "end"
  });
  rows.forEach((q, i) => {
    const y = top + i * rh;
    txt(g, x0, y + 12, q.ko, {
      class: "k"
    });
    [
      [q.open, "--open", 18, "v"],
      [q.road, "--quiet", 35, ""]
    ].forEach(([v, c, dy, k]) => {
      right(g, x0, sx(v), y + dy, 14, css(c));
      txt(g, sx(v) + 7, y + dy + 11.5, percent(v), k ? {
        class: k
      } : {});
    });
    txt(g, W, y + 36, decimal(q.open / q.road) + "배", {
      "text-anchor": "end",
      class: "v",
      "font-size": 16
    });
    hover(el("rect", {
      x: 0,
      y,
      width: W,
      height: rh - 6,
      fill: "transparent"
    }, g), [
      ["", q.ko],
      [percent(q.open), `대형카페 (90% ${integer(q.lo)}~${integer(q.hi)}%)`],
      [percent(q.road), "도로변 전체"]
    ]);
  });
}

function columns(g, W, H, rows, {
  mx,
  ref,
  refText,
  w = .72,
  m = {
    t: 24,
    b: 40
  }
}) {
  const bw = W / rows.length,
    y0 = H - m.b,
    sy = v => y0 - v / mx * (y0 - m.t),
    lift = y => ref != null && y > sy(ref) - 4 && y < sy(ref) + 13 ? sy(ref) - 6 : y;
  el("line", {
    x1: 0,
    x2: W,
    y1: y0,
    y2: y0,
    stroke: css("--rule")
  }, g);
  rows.forEach((q, i) => {
    const cx = bw * (i + .5),
      b = Math.min(bw * w, 64);
    up(g, cx - b / 2, b, sy(q.v), y0, css(q.fill));
    if (q.lo != null) span(g, cx, sy(q.lo), cx, sy(q.hi));
    if (q.value !== false) txt(g, cx, lift(sy(q.hi ?? q.v) - 7), q.value ?? percent(q.v), {
      "text-anchor": "middle",
      ...(q.bold ? {
        class: "v"
      } : {})
    });
    [q.label, q.sub].forEach((s, k) => s && txt(g, cx, y0 + 17 + k * 16, s, {
      "text-anchor": i === 0 && q.edge ? "start" : i === rows.length - 1 && q.edge ?
        "end" : "middle",
      ...(q.edge ? {
        x: i ? W : 0
      } : {}),
      ...(k === 0 && q.bold ? {
        class: "k"
      } : {})
    }));
    if (q.tip) hover(el("rect", {
      x: bw * i,
      y: 0,
      width: bw,
      height: y0,
      fill: "transparent"
    }, g), q.tip);
  });
  if (ref != null) {
    dash(g, 0, sy(ref), W, sy(ref));
    txt(g, W, sy(ref) - 6, refText, {
      "text-anchor": "end",
      stroke: css("--card"),
      "stroke-width": 4,
      "paint-order": "stroke"
    });
  }
}
const drawDeciles = (g, W, H) => columns(g, W, H, RESULTS.deciles.map((v, i) => ({
  v,
  fill: i ? "--quiet" : "--p2",
  bold: !i,
  value: i < 3 ? percent(v) : false,
  edge: i === 0 || i === 9,
  label: ["상위 10%", , , , , , , , , "하위 10%"][i],
  tip: [
    ["", `상위 ${i*10}~${i*10+10}%`],
    [percent(v), "신규 대형카페 비율"]
  ]
})), {
  mx: 60,
  ref: 10,
  refText: "무작위 10%",
  m: {
    t: 24,
    b: 26
  }
});

const MODELS = [
  ["seoul", "서울 접근성"],
  ["cafes", "주변 카페 수"],
  ["grid", "격자 모델 (21개)"],
  ["spot", "입지 모델 (4개)"]
];

function drawModels(g, W) {
  const lw = 136,
    r = 46,
    sx = v => lw + (v - 50) / 50 * (W - lw - r),
    rh = 54;
  [
    [50, "50", "middle"],
    [75, "75", "middle"],
    [100, "100", "middle"]
  ].forEach(([t, s, a]) => {
    el("line", {
      x1: sx(t),
      x2: sx(t),
      y1: 4,
      y2: 4 * rh,
      stroke: css("--line")
    }, g);
    txt(g, sx(t), 4 * rh + 17, s, {
      "text-anchor": a
    });
  });
  MODELS.forEach(([k, t], i) => {
    const [v, lo, hi] = RESULTS.models[k], y = i * rh + 14, on = i === 3;
    txt(g, lw - 10, y + 17, t, {
      "text-anchor": "end",
      ...(on ? {
        class: "k",
        "font-weight": 600
      } : {})
    });
    right(g, sx(50), sx(v), y, 24, css(on ? "--p2" : "--quiet"));
    span(g, sx(lo), y + 12, sx(hi), y + 12);
    txt(g, sx(hi) + 8, y + 17, decimal(v), on ? {
      class: "v"
    } : {});
    hover(el("rect", {
      x: 0,
      y: y - 6,
      width: W,
      height: rh - 4,
      fill: "transparent"
    }, g), [
      ["", t],
      [decimal(v) + "점", `(90% ${decimal(lo)}~${decimal(hi)})`]
    ]);
  });
}

const drawRetention = (g, W, H) => columns(g, W, H, RESULTS.survival.bands.map((b, i) => ({
  v: b.y5[0],
  lo: b.y5[1],
  hi: b.y5[2],
  fill: i ? "--quiet" : "--p2",
  bold: true,
  label: ["상위 5%", "5~25%", "하위 75%"][i],
  sub: b.n + "곳",
  tip: [
    ["", `${["상위 5%","상위 5~25%","하위 75%"][i]} · ${b.n}곳`],
    [percent(b.y5[0]), `5년 유지율 (90% ${integer(b.y5[1])}~${integer(b.y5[2])}%)`]
  ]
})), {
  mx: 100,
  w: .5
});
const drawYearly = (g, W, H) => {
  const a = RESULTS.yearly.year.map((y, i) => [y, RESULTS.yearly.n[i]]).filter(q => q[0] >= 2008),
    mx = Math.max(...a.map(q => q[1])),
    top = a.findIndex(q => q[1] === mx);
  columns(g, W, H, a.map(([y, v], i) => ({
    v,
    fill: "--open",
    value: i === top ? v + "곳" : false,
    label: (y - 2008) % 6 === 0 ? String(y) : "",
    tip: [
      ["", y + "년"],
      [v + "곳", y === YEAR ?
        `(${SNAPSHOT} 기준)` : ""
      ]
    ]
  })), {
    mx: mx * 1.02,
    w: .78,
    m: {
      t: 24,
      b: 26
    }
  });
};
