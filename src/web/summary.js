/** 커피잔과 값의 목록 */
const parts = (host, text) => host.replaceChildren(...text.split(" · ").map(s => make("span", s)));
const cupRow = (id, name, note, rows) => {
  const host = $(id),
    cap = make("figcaption", name),
    row = make("div", null, "shelf");
  if (note) cap.append(make("small", note));
  rows.forEach(([share, value, label, sub]) => {
    const d = make("div"),
      t = make("div");
    t.append(make("b", value), make("span", label));
    if (sub) t.append(make("small", sub));
    d.append(cup(share, null, "ink"), t);
    row.append(d);
  });
  host.replaceChildren(cap, row);
};

function summary() {
  const { models, survival, fresh, sparse, sizes, reused } = RESULTS,
    [top, ...others] = survival.bands.map(b => percent(b.y5[0])),
    [low, high] = others.sort(),
    period = `${RESULTS.from}~${YEAR}년 개업 ${RESULTS.n}곳`,
    points = v => decimal(v) + "점",
    within200m = reused + ((100 - reused) * fresh.food_200m) / 100;
  $("#kpi").append(
    ...[
      [
        "why",
        reused,
        percent(reused),
        "음식점 이력 부지 입점",
        `200m 이내 ${percent(within200m)} · 도로변 전체 ${percent(fresh.road_food_200m)}`,
      ],
      [
        "trust",
        RESULTS.deciles[0],
        percent(RESULTS.deciles[0]),
        "점수 상위 10% 입지 적중",
        "무작위 10%",
      ],
      [
        "after",
        survival.bands[0].y5[0],
        top,
        "상위 5% 입지 5년 유지율",
        `그 외 ${low === high ? low : low.replace("%", "~") + high}`,
      ],
    ].map(([view, share, value, name, note], i) => {
      const a = make("a", null, "kpi");
      a.href = "#" + view;
      a.dataset.for = view;
      a.style.setProperty("--i", i);
      const small = make("small");
      parts(small, note);
      a.append(cup(share), make("b", value), make("strong", name), small);
      return a;
    }),
  );

  parts($("#whysub"), `대형카페 ${RESULTS.conditions.n}곳과 도로변 전체의 비교`);
  cupRow("#alone", "요인별 예측 점수", "개업지 평균 백분위 · 무작위 50", [
    [models.spot[0], points(models.spot[0]), "4개 요인"],
    [models.food[0], points(models.food[0]), "음식점 이력 단독"],
    [models.building[0], points(models.building[0]), "건물 인접 단독"],
  ]);
  figure("#cond", "요인별 해당 비율", null, 280, drawConditions);
  figure("#ratio", "수변 조망 상위 20% 입점 배율", "도로변 전체 대비 · 90% 구간", 120, drawRatio);

  parts($("#trustsub"), `${period} · 전년도까지 자료로 예측`);
  figure("#ten", "점수 구간별 신규 대형카페 비율", "도로변 10분위", 230, drawDeciles);
  figure("#maps", "모델별 예측 점수", "개업지 평균 백분위 · 90% 구간", 230, drawModels);
  cupRow("#split", "조건별 예측 점수", "개업지 평균 백분위 · 무작위 50", [
    [RESULTS.same_city, points(RESULTS.same_city), "동일 시군 내 비교"],
    [fresh.score, points(fresh.score), "음식점 이력 외 부지", fresh.n + "곳"],
    [RESULTS.within_1km, points(RESULTS.within_1km), "반경 1km 내 비교"],
    [sparse.score, points(sparse.score), "카페 희소 지역", sparse.n + "곳"],
  ]);

  parts($("#aftersub"), "유지율: 카페 업종 유지 비율 · 1년 내 카페 승계 포함");
  figure(
    "#trend",
    "연도별 신규 대형카페",
    `${YEAR}년 ${SNAPSHOT} 기준 ${RESULTS.yearly.n.at(-1)}곳`,
    230,
    drawYearly,
  );
  figure(
    "#last",
    "점수 구간별 5년 유지율",
    `${survival.from}년 이후 개업 ${survival.n}곳 · 90% 구간`,
    230,
    drawRetention,
  );
  cupRow("#keep", "전체 대형카페", null, [
    [survival.y3[0], percent(survival.y3[0]), "3년 유지율"],
    [survival.y5[0], percent(survival.y5[0]), "5년 유지율"],
    [sizes.new, percent(sizes.new), "신축 건물 비율"],
  ]);
  figure("#size", "면적 중앙값", null, 120, drawSizes);
}
