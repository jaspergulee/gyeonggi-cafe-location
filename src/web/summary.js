function summary() {
  const {
    models,
    survival,
    fresh,
    sparse,
    view,
    sizes,
    reused
  } = RESULTS;
  const [top, ...others] = survival.bands.map(b => percent(b.y5[0]));
  const [low, high] = others.sort();
  const period = `${RESULTS.from}~${YEAR}년 개업 ${RESULTS.n}곳`;
  const points = v => decimal(v) + "점";
  const lift = ([v, lo, hi]) => `${decimal(v)}배 (${decimal(lo)}~${decimal(hi)})`;
  const within200m = reused + (100 - reused) * fresh.food_200m / 100;

  $("#lead").textContent =
    `읍·면 도로변 ${integer(POINTS / 1e4)}만 지점 · 200㎡ 이상 독립 카페 · 아파트 ${DATA.walk}m 밖`;
  $("#tiles").append(...[
    ["#why", percent(reused), "음식점 이력 부지 입점",
      `200m 이내 포함 ${percent(within200m)} · 도로변 전체 ${percent(fresh.road_food_200m)}`
    ],
    ["#trust", percent(RESULTS.deciles[0]), "점수 상위 10% 입지 적중", `${period} · 무작위 10%`],
    ["#after", top, "상위 5% 입지 5년 유지율",
      `그 외 ${low === high ? low : low.replace("%", "~") + high}`
    ]
  ].map(([link, value, title, note]) => {
    const tile = make("a", null, "tile");
    tile.href = link;
    tile.append(make("b", value), make("span", title), make("small", note));
    return tile;
  }));

  const closed = make("span");
  closed.append(make("i", null, "dot shut"), "폐업");
  $("#legend").append(make("span", "평균 대비 개업 비율"), ...BANDS.map((b, i) => {
    const item = make("span"),
      color = make("i", null, "road");
    color.style.background = COLORS[i];
    item.append(color, make("b", times(b.lift)), " " + b.label);
    return item;
  }), closed);

  $("#whysub").textContent = `대형카페 ${RESULTS.conditions.n}곳 · 도로변 전체 비교`;
  $("#whysay").append(facts("요인별 예측 점수", [
    ["4개 요인", points(models.spot[0])],
    ["음식점 이력 단독", points(models.food[0])],
    ["건물 인접 단독", points(models.building[0])]
  ]), facts("수변 조망 상위 20% 입점 배율 (90% 구간)", [
    ["대형카페", lift(view.large)],
    ["소형카페", lift(view.small)]
  ]));

  $("#trustsub").textContent = `${period} · 전년도까지 자료로 예측`;
  $("#trustsay").append(facts(null, [
    ["동일 시군 내 비교", points(RESULTS.same_city)],
    [`카페 희소 지역 ${sparse.n}곳`, points(sparse.score)]
  ]), facts(null, [
    ["반경 1km 내 비교", points(RESULTS.within_1km)],
    [`음식점 이력 외 부지 ${fresh.n}곳`, points(fresh.score)]
  ]));

  $("#aftersub").textContent = "유지율: 카페 업종 유지 비율 · 1년 내 카페 승계 포함";
  $("#size").append(facts(null, [
    ["3년 유지율", percent(survival.y3[0])],
    ["5년 유지율", percent(survival.y5[0])],
    ["신축 건물 비율", percent(sizes.new)]
  ]), facts(null, [
    ["카페 면적 중앙값", integer(sizes.cafe) + "㎡"],
    ["대지 면적 중앙값", integer(sizes.land) + "㎡"],
    ["건물 면적 중앙값", integer(sizes.building) + "㎡"]
  ]));
}
