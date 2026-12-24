summary();
figure("#cond", "요인별 해당 비율", null, 300, drawConditions);
figure("#ten", "점수 구간별 신규 대형카페 비율", "도로변 10분위", 250, drawDeciles);
figure("#maps", "모델별 예측 점수", "개업지 평균 백분위 · 무작위 50 · 90% 구간", 250, drawModels);
figure("#last", "점수 구간별 5년 유지율",
  `${RESULTS.survival.from}년 이후 개업 ${RESULTS.survival.n}곳 · 90% 구간`, 250, drawRetention);
figure("#trend", "연도별 신규 대형카페",
  `${YEAR}년 ${SNAPSHOT} 기준 ${RESULTS.yearly.n.at(-1)}곳`, 250, drawYearly);
sample("양평군 서종면");
map.on("click", e => go({
  lat: e.latlng.lat,
  lon: e.latlng.lng
}));
$("#reset").onclick = reset;
$("#find").onsubmit = e => {
  e.preventDefault();
  search();
};
$("#q").onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    search();
  }
};
$("#q").oninput = e => {
  e.target.style.height = "";
  e.target.style.height = Math.max(114, e.target.scrollHeight + 2) + "px";
};
$("#show").onclick = e => {
  const b = e.target.closest("button");
  if (!b) return;
  MIN_SCORE = +b.dataset.min;
  document.querySelectorAll("#show button").forEach(x => x.classList.toggle("on", x === b));
  roadLayer.redraw();
};
$("#real").onchange = e => e.target.checked ? cafeLayer.addTo(map) : cafeLayer.remove();
const links = [...document.querySelectorAll("#nav a")],
  seen = new IntersectionObserver(a => a.forEach(x => {
    if (x.isIntersecting) links.forEach(l => {
      const on = l.hash === "#" + x.target.id,
        bar = l.parentNode;
      l.classList.toggle("on", on);
      if (on) bar.scrollLeft = l.offsetLeft - (bar.clientWidth - l.offsetWidth) / 2;
    });
  }), {
    rootMargin: "-30% 0px -60% 0px"
  });
document.querySelectorAll("main>section").forEach(s => seen.observe(s));
let wait;
addEventListener("resize", () => {
  clearTimeout(wait);
  wait = setTimeout(() => {
    FIGURES.forEach(f => f());
    map.invalidateSize();
  }, 150);
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => FIGURES.forEach(f => f()));
