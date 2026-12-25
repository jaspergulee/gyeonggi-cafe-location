/* 제목 옆 i 단추와 설명 창. 글은 notes.md */
const { reused, fresh, models, survival, sizes } = RESULTS,
  WITHIN_200M = reused + ((100 - reused) * fresh.food_200m) / 100,
  [TOP_KEPT, ...OTHERS_KEPT] = survival.bands.map(b => integer(b.y5[0])),
  KEPT = [...new Set(OTHERS_KEPT.sort())].join("~");

/** 설명 글의 {이름} 자리에 들어가는 계산값 */
const VALUES = {
  "음식점 땅": integer(reused),
  "200m 안": integer(WITHIN_200M),
  "도로변 200m 안": integer(fresh.road_food_200m),
  "상위 10% 적중": integer(RESULTS.deciles[0]),
  "다른 자리 유지율": KEPT,
  "상위 1% 배율": integer(BANDS[0].lift),
  "지점 수": integer(POINTS / 1e4),
  "4개 요인 점수": decimal(models.spot[0]),
  "4개 요인 등수": integer(100 - models.spot[0]),
  "대형카페 조망 배율": decimal(RESULTS.view.large[0]),
  "소형카페 조망 배율": decimal(RESULTS.view.small[0]),
  올해: YEAR,
  기준일: SNAPSHOT,
  "카페 면적": integer(sizes.cafe),
  "카페 평수": integer(sizes.cafe / 3.3058),
};
const fillIn = name =>
  NOTES[name].map(p => p.replace(/\{(.+?)\}/g, (all, key) => VALUES[key] ?? all));

/** 설명하는 그림을 가리지 않는 자리: 그림의 오른쪽, 왼쪽, 위. 모두 좁으면 단추 아래나 위 */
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
  if (!NOTES[name]) return "";
  const b = make("button", "i", "info"),
    mouse = run => e => e.pointerType === "mouse" && run();
  b.type = "button";
  b.setAttribute("aria-label", `${name} 설명`);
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
