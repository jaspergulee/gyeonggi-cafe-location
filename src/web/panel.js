const PLACES = [];
let SELECTED = null;
const selection = () => [...new Set([...PLACES, SELECTED])].filter(Boolean);
const named = (r, parts) => {
  const name = r.name || r.where;
  return name ? addressName(name.split(" ").slice(-parts).join(" ")) : word("unnamed");
};
const title = r => named(r, Infinity),
  // on a flag: 남종면 분원리 or 분원리 65, in English Bunwon-ri or 65 Bunwon-ri
  short = r => named(r, 2).split(", ")[0];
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

/** Score sheet of the chosen place */
function panel(r) {
  const p = $("#panel"),
    top = make("div", null, "where");
  p.replaceChildren();
  if (!r) return;
  top.append(make("b", title(r)));
  if (!PLACES.includes(r)) {
    const b = make("button", word("compare"));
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
  score.append(make("span", ok ? rankText(r.pct) : word("no_score")));
  if (ok) score.append(cup(r.pct, 60, "ink"));
  const basis = make(
    "p",
    ok ? word("among", POINT_COUNT) : word(r.kind, { m: distance(REACH) }),
    "note",
  );
  p.append(score, basis);
  if (ok) {
    basis.append(info(word("score")));
    const row = make("div", null, "cups");
    [
      ...r.feat.map(q => [q.k, q.rank, distance(q.m)]),
      ["view", r.view, r.view == null ? word("no_view") : ""],
    ].forEach(([k, rank, m]) => {
      const d = make("div");
      d.append(
        cup(rank ?? 0, 46, "ink"),
        make("b", rank == null ? "–" : rankText(rank)),
        make("span", word(k)),
        make("small", m),
      );
      row.append(d);
    });
    p.append(
      block(word("why"), row),
      block(
        null,
        facts([
          [word("rank_1km"), rankText(r.near)],
          [word("lift"), times(r.band.lift)],
        ]),
      ),
    );
  } else if (r.kind === "walk")
    p.append(block(null, facts([[word("apartments"), distance(r.apt)]])));
  else if (r.kind === "far")
    p.append(
      block(
        null,
        facts([
          [word("next_road"), distance(r.next.d)],
          [word("next_score"), rankText(r.next.pct)],
        ]),
      ),
    );
  if (r.kind !== "out")
    p.append(
      block(
        word("large_3km"),
        facts([
          [word("in_business"), count(r.big.on)],
          [
            word("open_close", { year: r.big.since }),
            `${count(r.big.open)} · ${count(r.big.close)}`,
          ],
        ]),
      ),
    );
  const around = nearby(r.x, r.y),
    pick = (type, n) => around.filter(q => q.type === type).slice(0, n),
    list = [...pick("station", 1), ...pick("ic", 1), ...pick("sight", 2), ...pick("lake", 1)].sort(
      (a, b) => a.d - b.d,
    );
  if (list.length)
    p.append(block(word("around"), facts(list.map(q => [q.name, distance(q.d)]))));
  if (ok && r.off > 50) p.append(make("p", word("off_road", { m: distance(r.off) }), "note"));
  if (r.err > 50) p.append(make("p", word("uncertain", { m: distance(r.err) }), "note"));
  p.append(
    html(
      "p",
      `<a href='https://www.eum.go.kr/' target='_blank' rel='noopener'>${word("land_records")}</a><a href='https://rt.molit.go.kr/' target='_blank' rel='noopener'>${word("sale_prices")}</a>`,
      "links",
    ),
  );
}

/** Comparison table */
function table() {
  const box = $("#compare");
  box.replaceChildren();
  document.body.classList.toggle("listed", PLACES.length > 1);
  if (!PLACES.length) return;
  const t = make("table"),
    h = make("tr"),
    b = make("tbody"),
    head = make("thead");
  ["place", "score", "within_1km", "food", "cafe", "road", "view", "large_near"].forEach(name =>
    h.append(make("th", word(name))),
  );
  h.append(make("th"));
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
    score.append(cup(ok ? r.pct : 0, 24, "ink"), ok ? rankText(r.pct) : word("no_score"));
    tr.append(first, score);
    [
      ok ? rankText(r.near) : "–",
      ...(ok ? r.feat.map(q => distance(q.m)) : ["–", "–", "–"]),
      ok && r.view != null ? rankText(r.view) : "–",
      count(r.big.on),
    ].forEach(s => tr.append(make("td", s)));
    const x = make("button", "×"),
      td = make("td");
    x.setAttribute("aria-label", word("remove"));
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
