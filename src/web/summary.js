/** Cups with values, and the titles above the charts */
const parts = (host, text) => host.replaceChildren(...text.split(" · ").map(s => make("span", s)));
const cupRow = (id, name, sub, rows) => {
  const host = $(id),
    cap = make("figcaption", word(name)),
    row = make("div", null, "shelf");
  cap.append(info(word(name)));
  if (sub) cap.append(make("small", word(sub)));
  rows.forEach(([share, value, label, sub]) => {
    const d = make("div"),
      t = make("div");
    t.append(make("b", value), make("span", word(label)));
    if (sub) t.append(make("small", sub));
    d.append(cup(share, null, "ink"), t);
    row.append(d);
  });
  host.replaceChildren(cap, row);
};

function summary() {
  const { sparse } = RESULTS,
    period = word("period", { from: RESULTS.from, to: YEAR, n: RESULTS.n }),
    scored = (v, name, n) => [v, points(v), name, n && sample(n)],
    share = (v, name) => [v, percent(v), name];
  FIGURES.length = 0;
  $("#kpi").replaceChildren(
    ...[
      [
        "why",
        reused,
        percent(reused),
        "former",
        { near: percent(WITHIN_200M), road: percent(fresh.road_food_200m) },
      ],
      ["trust", RESULTS.deciles[0], percent(RESULTS.deciles[0]), "hits"],
      ["after", survival.bands[0].y5[0], TOP_KEPT + "%", "kept", { range: keptElsewhere() }],
    ].map(([view, share, value, name, values], i) => {
      const box = make("div", null, "kpi"),
        link = make("a", word(name)),
        head = make("strong"),
        small = make("small");
      box.dataset.for = view;
      box.style.setProperty("--i", i);
      link.href = "#" + view;
      head.append(link, info(word(name)));
      parts(small, word(name + "_sub", values));
      box.append(cup(share), make("b", value), head, small);
      return box;
    }),
  );

  parts($("#whysub"), word("why_sub", { n: RESULTS.conditions.n }));
  cupRow("#alone", "by_factor", "mean_random", [
    scored(models.spot[0], "all_factors"),
    scored(models.food[0], "food_only"),
    scored(models.building[0], "building_only"),
  ]);
  figure("#cond", "conditions", null, 280, drawConditions);
  figure("#ratio", "view_lift", word("view_lift_sub"), 120, drawRatio);

  parts($("#trustsub"), word("trust_sub", { period }));
  figure("#ten", "deciles", word("deciles_sub"), 230, drawDeciles);
  figure("#maps", "by_model", word("mean_interval"), 230, drawModels);
  cupRow("#split", "harder", "mean_random", [
    scored(RESULTS.same_city, "same_city"),
    scored(fresh.score, "fresh", fresh.n),
    scored(RESULTS.within_1km, "same_1km"),
    scored(sparse.score, "sparse", sparse.n),
  ]);

  parts($("#aftersub"), word("after_sub"));
  figure(
    "#trend",
    "by_year",
    word("by_year_sub", { year: YEAR, date: lastDay(), n: RESULTS.yearly.n.at(-1) }),
    230,
    drawYearly,
  );
  figure(
    "#last",
    "survival",
    word("survival_sub", { from: survival.from, n: survival.n }),
    230,
    drawRetention,
  );
  cupRow("#keep", "all_large", null, [
    share(survival.y3[0], "kept_3"),
    share(survival.y5[0], "kept_5"),
    share(sizes.new, "new_building"),
  ]);
  figure("#size", "sizes", null, 120, drawSizes);
}
