/* The i buttons next to titles and the window they open. Texts: notes.ko.md, notes.en.md */
const { reused, fresh, models, survival, sizes } = RESULTS,
  WITHIN_200M = reused + ((100 - reused) * fresh.food_200m) / 100,
  [TOP_KEPT, ...OTHERS_KEPT] = survival.bands.map(b => integer(b.y5[0])),
  keptElsewhere = () => fromTo(...new Set(OTHERS_KEPT.sort())),
  POINT_COUNT = { man: integer(POINTS / 1e4), points: integer(Math.round(POINTS / 1e4) * 1e4) };

/** Computed values for the {names} in the notes */
const noteValues = () => ({
  ...POINT_COUNT,
  former: integer(reused),
  former_200m: integer(WITHIN_200M),
  roadside_200m: integer(fresh.road_food_200m),
  top10: integer(RESULTS.deciles[0]),
  kept_elsewhere: keptElsewhere(),
  lift_top1: integer(BANDS[0].lift),
  score: decimal(models.spot[0]),
  position: integer(100 - models.spot[0]),
  view_large: decimal(RESULTS.view.large[0]),
  view_small: decimal(RESULTS.view.small[0]),
  year: YEAR,
  date: lastDay(),
  cafe_sqm: integer(sizes.cafe),
  cafe_pyeong: integer(sizes.cafe / 3.3058),
  cafe_sqft: integer(Math.round(sizes.cafe * 1.07639) * 10),
});
const fillIn = name => NOTES[LANG][name].map(p => insert(p, noteValues()));

/** A spot that leaves the figure in view: right of it, left, above, or else next to the button */
function besides(button, w, h) {
  const { left, top, bottom } = button.getBoundingClientRect(),
    figure = button.closest("figure, #slip")?.getBoundingClientRect();
  if (figure) {
    const level = Math.min(top - 14, innerHeight - h - 8);
    if (figure.right + w + 20 <= innerWidth) return [figure.right + 12, level];
    if (figure.left - w >= 20) return [figure.left - w - 12, level];
    if (figure.top - h >= 18) return [left - 16, figure.top - h - 10];
  }
  return [left - 16, bottom + h + 18 <= innerHeight ? bottom + 10 : top - h - 10];
}

function explain(button, name) {
  tip.className = "guide";
  tip.replaceChildren(...fillIn(name).map(p => make("p", p)));
  tip.style.display = "block";
  const { offsetWidth: w, offsetHeight: h } = tip,
    [x, y] = besides(button, w, h);
  tip.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px";
  tip.style.top = Math.max(8, y) + "px";
}

function info(name) {
  if (!NOTES[LANG][name]) return "";
  const b = make("button", "i", "info"),
    mouse = run => e => e.pointerType === "mouse" && run();
  b.type = "button";
  b.setAttribute("aria-label", word("about", { name }));
  b.setAttribute("aria-describedby", "tip");
  b.onpointerenter = mouse(() => explain(b, name));
  b.onpointerleave = mouse(hush);
  b.onclick = b.onfocus = () => explain(b, name);
  b.onblur = hush;
  b.onkeydown = e => e.key === "Escape" && hush();
  return b;
}
document.addEventListener("pointerdown", e => e.target.closest(".info") || hush());
addEventListener("scroll", hush, { capture: true, passive: true });
