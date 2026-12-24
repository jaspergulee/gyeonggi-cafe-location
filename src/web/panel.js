const LABEL = {
    food: "음식점 이력 부지",
    cafe: "카페 이력 부지",
    road: "주요 도로"
  },
  PLACES = [];
let SELECTED = null;
const facts = (title, rows) => {
  const d = make("dl", null, "kv");
  if (title) d.append(make("h3", title));
  rows.forEach(([k, v]) => {
    const r = make("div");
    r.append(make("dt", k), make("dd", v));
    d.append(r);
  });
  return d;
};
const bar = (name, value, rank) => {
  const d = make("div"),
    t = make("span", null, "t"),
    i = make("i"),
    b = make("b", name + " ");
  i.style.width = Math.max(rank ? 2 : 0, rank ?? 0) + "%";
  t.append(i);
  b.append(make("span", value));
  d.append(b, make("span", rank == null ? "–" : rankText(rank), "v"), t);
  return d;
};
const around = r => facts("반경 3km 대형카페", [
  ["영업 중", r.big.on + "곳"],
  [r.big.since + "년 이후 개업", r.big.open + "곳"],
  [r.big.since + "년 이후 폐업", r.big.close + "곳"]
]);

function panel(r) {
  const p = $("#panel"),
    add = (t, s, c) => p.append(make(t, s, c));
  p.replaceChildren();
  const top = make("div", (r.sample ? "예시 · " : "") + (r.name || r.where || "선택 위치"), "where"),
    b = make("button", PLACES.includes(r) ? "추가됨" : "비교 추가", "btn small");
  b.disabled = PLACES.includes(r);
  b.onclick = () => {
    PLACES.push(r);
    table();
    choose(r);
  };
  top.append(b);
  p.append(top);
  if (r.kind !== "ok") {
    add("div", "점수 없음", "score");
    p.append(facts(null, r.kind === "walk" ? [
      ["제외 사유", "도보 상권"],
      ["아파트 거리", distance(r.apt)]
    ] : r.kind === "far" ? [
      ["제외 사유", `도로 ${REACH}m 밖`],
      ["최근접 도로", distance(r.next.d)],
      ["최근접 도로변 점수", rankText(r.next.pct)]
    ] : [
      ["제외 사유", "분석 범위 밖"]
    ]));
    if (r.kind !== "out") p.append(around(r));
    return;
  }
  add("div", rankText(r.pct), "score");
  add("p", `경기 교외 도로변 ${integer(POINTS/1e4)}만 지점 기준`, "note");
  p.append(facts(null, [
    ["반경 1km 내 순위", rankText(r.near)],
    ["평균 대비 개업 비율", times(r.band.lift)]
  ]));
  const f = make("div", null, "four"),
    h = make("p", null, "head");
  h.append(make("span", "입지 요인"), make("span", "전체 순위"));
  f.append(h);
  r.feat.forEach(q => f.append(bar(LABEL[q.k], distance(q.m), q.rank)));
  f.append(bar("수변 조망", r.view == null ? "조망 없음" : "반경 1km 기준", r.view));
  p.append(f, around(r));
  if (r.off > 50) add("p", `도로 거리 ${distance(r.off)} · 최근접 도로변 점수`, "note");
  if (r.err > 50) add("p", `주소 위치 오차 약 ${distance(r.err)} · 핀 이동 가능`, "note");
  p.append(html("p",
    "<a href='https://www.eum.go.kr/' target='_blank' rel='noopener'>토지이음</a> · <a href='https://rt.molit.go.kr/' target='_blank' rel='noopener'>실거래가 공개시스템</a>",
    "note"));
}

function go(q) {
  const r = Object.assign(analyze(q), {
    err: q.err,
    sample: q.sample
  });
  choose(r);
  return r;
}

function choose(r, zoom) {
  SELECTED = r;
  panel(r);
  pins();
  if (zoom) map.setView([r.lat, r.lon], Math.max(map.getZoom(), zoom), {
    animate: false
  });
  document.querySelectorAll("#compare tbody tr").forEach((t, i) => t.classList.toggle("on", PLACES[
    i] === r));
}
map.createPane("focus").style.zIndex = 450;

function pins() {
  pinLayer.clearLayers();
  if (!SELECTED) return;
  L.circle([SELECTED.lat, SELECTED.lon], {
    pane: "focus",
    radius: ROAD.near,
    color: "#191919",
    weight: 1.5,
    fill: false,
    dashArray: "5 5",
    interactive: false
  }).addTo(pinLayer);
  [...PLACES, ...(PLACES.includes(SELECTED) ? [] : [SELECTED])].forEach(r => {
    const i = PLACES.indexOf(r),
      on = r === SELECTED;
    const m = L.marker([r.lat, r.lon], {
      draggable: true,
      zIndexOffset: on ? 1000 : 0,
      icon: L.divIcon({
        className: "pin" + (i < 0 ? "" : " no") + (on ? " on" : ""),
        html: i < 0 ? "" : String(i + 1),
        iconSize: null
      }),
      title: "드래그 이동"
    }).on("click", () => choose(r)).on("dragend", e => {
      const p = e.target.getLatLng(),
        q = analyze({
          lat: p.lat,
          lon: p.lng
        });
      if (i >= 0) PLACES[i] = q;
      SELECTED = q;
      table();
      choose(q);
    }).addTo(pinLayer);
    if (i >= 0) m.bindTooltip(r.name || r.where || "선택 위치", {
      permanent: on,
      direction: "top",
      offset: [0, on ? -16 : -12]
    });
  });
}
let FOCUS = false;
const listed = () => {
  if (!PLACES.length) FOCUS = false;
  const c = $("#map").classList;
  c.toggle("focus", FOCUS);
  c.toggle("listed", PLACES.length > 0);
  map.invalidateSize({
    animate: false
  });
};
const reset = () => {
  PLACES.length = 0;
  $("#q").value = "";
  $("#q").style.height = "";
  $("#msg").textContent = "";
  table();
  map.setView(...HOME, {
    animate: false
  });
  sample("양평군 서종면");
};

function table() {
  const box = $("#compare");
  box.replaceChildren();
  listed();
  if (!PLACES.length) return;
  const t = make("table"),
    h = make("tr"),
    b = make("tbody"),
    w = make("div", null, "scroll");
  ["위치", "점수", "1km 내 순위", "음식점 이력", "카페 이력", "주요 도로", "수변 조망", "3km 대형카페", ""].forEach(s => h
    .append(make("th", s)));
  const th = make("thead");
  th.append(h);
  t.append(th, b);
  PLACES.forEach((r, n) => {
    const tr = make("tr"),
      ok = r.kind === "ok",
      first = make("td");
    tr.tabIndex = 0;
    tr.classList.toggle("on", r === SELECTED);
    first.append(make("span", n + 1, "no"), r.name || r.where || "선택 위치");
    tr.append(first);
    [ok ? rankText(r.pct) : "점수 없음", ok ? rankText(r.near) : "–", ...(ok ? r.feat.map(q => distance(q
      .m)) : ["–", "–", "–"]), ok && r.view != null ? rankText(r.view) : "–", r.big.on + "곳"]
    .forEach(s => tr.append(make("td", s)));
    const x = make("button", "×"),
      td = make("td");
    x.setAttribute("aria-label", "비교 삭제");
    x.onclick = e => {
      e.stopPropagation();
      PLACES.splice(n, 1);
      if (r === SELECTED && PLACES.length) SELECTED = PLACES[Math.min(n, PLACES.length - 1)];
      table();
      choose(SELECTED);
    };
    td.append(x);
    tr.append(td);
    tr.onclick = () => choose(r, 12);
    tr.onkeydown = e => {
      if (e.key === "Enter" && e.target === tr) choose(r, 12);
    };
    b.append(tr);
  });
  w.append(t);
  box.append(w);
}

function search() {
  const lines = [...new Set($("#q").value.split("\n").map(s => s.trim()).filter(Boolean))].slice(0,
      20),
    bad = [],
    got = [];
  let far = null;
  if (!lines.length) return;
  lines.forEach(s => {
    const a = locate(s);
    if (a.lat) got.push(Object.assign(analyze(a), {
      err: a.err
    }));
    else {
      bad.push(a.error);
      far = a.far;
    }
  });
  $("#msg").textContent = bad.join("\n");
  PLACES.splice(0, PLACES.length, ...got);
  FOCUS = got.length > 0;
  if (got.length) SELECTED = got[0];
  table();
  if (!got.length) {
    if (SELECTED) choose(SELECTED);
    if (far && lines.length === 1) map.setView([far.lat, far.lon], 13);
    return;
  }
  choose(got[0], got.length === 1 ? 13 : 0);
  if (got.length > 1) map.fitBounds(L.latLngBounds(got.map(r => [r.lat, r.lon])).pad(.2), {
    maxZoom: 13,
    animate: false
  });
  document.querySelector(".tools").scrollIntoView({
    block: "start"
  });
}

function sample(town) {
  let c = -1,
    b = -1;
  for (let i = 0; i < CELLS; i++)
    for (let j = FIRST[i]; j < FIRST[i + 1]; j++)
      if (NAMES[ROAD.town[j]] === town && (b < 0 || ROAD.p[j] > ROAD.p[b])) {
        b = j;
        c = i;
      }
  if (b >= 0) go({
    ...at(...spot(c, b), {}),
    sample: true
  });
}
