const LABEL = {
    food: "음식점 이력",
    cafe: "카페 이력",
    road: "주요 도로",
    view: "수변 조망",
  },
  PLACES = [];
let SELECTED = null;
const selection = () => [...new Set([...PLACES, SELECTED])].filter(Boolean);
const title = r => r.name || r.where || "선택 위치",
  short = r => title(r).split(" ").slice(-2).join(" ");
const facts = rows => {
  const d = make("dl");
  rows.forEach(([k, v]) => {
    const r = make("div");
    r.append(make("dt", k), make("dd", v));
    d.append(r);
  });
  return d;
};
const block = (name, ...nodes) => {
  const d = make("div", null, "block");
  if (name) {
    const h = make("h3", name);
    h.append(info(name));
    d.append(h);
  }
  d.append(...nodes);
  return d;
};

/** 선택 위치의 점수표 */
function panel(r) {
  const p = $("#panel"),
    top = make("div", null, "where");
  p.replaceChildren();
  if (!r) return;
  top.append(make("b", title(r)));
  if (!PLACES.includes(r)) {
    const b = make("button", "비교 추가");
    b.onclick = () => {
      PLACES.push(r);
      table();
      choose(r);
    };
    top.append(b);
  }
  p.append(top);
  const ok = r.kind === "ok";
  const score = make("div", null, "score");
  score.append(make("span", ok ? rankText(r.pct) : "점수 없음"));
  if (ok) score.append(cup(r.pct, 60, "ink"));
  const basis = make(
    "p",
    ok
      ? `경기 교외 도로변 ${integer(POINTS / 1e4)}만 지점 기준`
      : { walk: "아파트 도보 상권", far: `도로 ${REACH}m 밖`, out: "분석 범위 밖" }[r.kind],
    "note",
  );
  p.append(score, basis);
  if (ok) {
    basis.append(info("점수"));
    const row = make("div", null, "cups");
    [
      ...r.feat.map(q => [q.k, q.rank, distance(q.m)]),
      ["view", r.view, r.view == null ? "조망 없음" : ""],
    ].forEach(([k, rank, m]) => {
      const d = make("div");
      d.append(
        cup(rank ?? 0, 46, "ink"),
        make("b", rank == null ? "–" : rankText(rank)),
        make("span", LABEL[k]),
        make("small", m),
      );
      row.append(d);
    });
    p.append(
      block("입지 요인", row),
      block(
        null,
        facts([
          ["반경 1km 내 순위", rankText(r.near)],
          ["평균 대비 개업 비율", times(r.band.lift)],
        ]),
      ),
    );
  } else if (r.kind === "walk") p.append(block(null, facts([["아파트 거리", distance(r.apt)]])));
  else if (r.kind === "far")
    p.append(
      block(
        null,
        facts([
          ["최근접 도로", distance(r.next.d)],
          ["최근접 도로변 점수", rankText(r.next.pct)],
        ]),
      ),
    );
  if (r.kind !== "out")
    p.append(
      block(
        "반경 3km 대형카페",
        facts([
          ["영업 중", r.big.on + "곳"],
          [`${r.big.since}년 이후 개업 · 폐업`, `${r.big.open}곳 · ${r.big.close}곳`],
        ]),
      ),
    );
  const around = nearby(r.x, r.y),
    pick = (type, n) => around.filter(q => q.type === type).slice(0, n),
    list = [...pick("station", 1), ...pick("ic", 1), ...pick("sight", 2), ...pick("lake", 1)].sort(
      (a, b) => a.d - b.d,
    );
  if (list.length)
    p.append(block("주변 · 직선거리", facts(list.map(q => [q.name, distance(q.d)]))));
  if (ok && r.off > 50)
    p.append(make("p", `도로 거리 ${distance(r.off)} · 최근접 도로변 점수`, "note"));
  if (r.err > 50)
    p.append(make("p", `주소 위치 오차 약 ${distance(r.err)} · 핀 이동 가능`, "note"));
  p.append(
    html(
      "p",
      "<a href='https://www.eum.go.kr/' target='_blank' rel='noopener'>토지이음</a><a href='https://rt.molit.go.kr/' target='_blank' rel='noopener'>실거래가 공개시스템</a>",
      "links",
    ),
  );
}

/** 비교표 */
function table() {
  const box = $("#compare");
  box.replaceChildren();
  document.body.classList.toggle("listed", PLACES.length > 1);
  if (!PLACES.length) return;
  const t = make("table"),
    h = make("tr"),
    b = make("tbody"),
    head = make("thead");
  [
    "위치",
    "점수",
    "1km 내 순위",
    "음식점 이력",
    "카페 이력",
    "주요 도로",
    "수변 조망",
    "3km 대형카페",
    "",
  ].forEach(s => h.append(make("th", s)));
  head.append(h);
  t.append(head, b);
  PLACES.forEach((r, n) => {
    const tr = make("tr"),
      ok = r.kind === "ok",
      first = make("td"),
      score = make("td", null, "rank");
    tr.tabIndex = 0;
    tr.classList.toggle("on", r === SELECTED);
    first.append(make("span", n + 1, "no"), title(r));
    score.append(cup(ok ? r.pct : 0, 24, "ink"), ok ? rankText(r.pct) : "점수 없음");
    tr.append(first, score);
    [
      ok ? rankText(r.near) : "–",
      ...(ok ? r.feat.map(q => distance(q.m)) : ["–", "–", "–"]),
      ok && r.view != null ? rankText(r.view) : "–",
      r.big.on + "곳",
    ].forEach(s => tr.append(make("td", s)));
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
    tr.onclick = () => choose(r);
    tr.onkeydown = e => {
      if (e.key === "Enter" && e.target === tr) choose(r);
    };
    b.append(tr);
  });
  box.append(t);
}
