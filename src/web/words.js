/* Every word on the page, as [Korean, English]. {name} takes a computed value.
   The English is a close translation: noun phrases like the Korean, in title case.
   The longer texts behind the i buttons are in notes.ko.md and notes.en.md, whose headings
   must match the titles here. After an edit: uv run python src/dashboard.py --page */
const WORDS = {
  // Page
  title: ["경기도 교외 대형카페 입지 분석", "Gyeonggi Large Cafe Location Analysis"],
  map: ["입지 지도", "Location Map"],
  why: ["입지 요인", "Location Factors"],
  trust: ["신뢰도", "Reliability"],
  after: ["운영 현황", "Operating Status"],
  data: ["자료", "Data"],
  data_sources: [
    "행정안전부 지방행정 인허가 · 소상공인시장진흥공단 상가정보 · 국토교통부 건축물대장 · 문화체육관광부 관광지 입장객통계 · OpenStreetMap · Copernicus DEM",
    "Business Licenses (Interior Ministry) · Shop Registry (SEMAS) · Building Register (Land Ministry) · Visitor Counts (Culture Ministry) · OpenStreetMap · Copernicus DEM",
  ],
  maps: ["지도", "Maps"],
  language: ["언어", "Language"],
  map_sources: [
    "OpenFreeMap · © OpenMapTiles · © OpenStreetMap 기여자 · 고도 Mapzen",
    "OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors · Elevation by Mapzen",
  ],

  // Search
  address: ["주소 또는 좌표", "Address or Coordinates"],
  example: ["예)", "Korean Address, e.g."],
  search: ["검색", "Search"],
  reset: ["초기화", "Reset"],
  outside_korea: ["좌표 범위 오류", "Coordinates Out of Range"],
  ambiguous: [
    "중복 지명 · 시군, 읍·면 입력 필요: {names}",
    "Duplicate Place Name · City or Township Required: {names}",
  ],
  unlocated: [
    "{name}: 위치 자료 부족 · 지도에서 직접 선택",
    "{name}: Insufficient Location Data · Direct Selection on the Map",
  ],
  mountain: [
    "{q}: 산 번지 미지원 · 지도에서 직접 선택",
    "{q}: Mountain Lots Not Supported · Direct Selection on the Map",
  ],
  need_lot: ["{name}: 번지 입력 필요", "{name}: Lot Number Required"],
  need_number: ["{name}: 지번 또는 도로명 번호 입력 필요", "{name}: Lot Number or Road Number Required"],
  not_found: [
    "{q}: 검색 결과 없음 · 경기도 읍·면만 지원",
    "{q}: No Results · Korean Addresses in Rural Gyeonggi (읍·면) Only",
  ],

  // Score of a place
  score: ["점수", "Score"],
  no_score: ["점수 없음", "No Score"],
  top: ["상위 {p}%", "Top {p}%"],
  bottom: ["하위 {p}%", "Bottom {p}%"],
  times: ["{n}배", "{n}×"],
  count: ["{n}곳", "{n}"],
  sample: ["{n}곳", "n = {n}"],
  food: ["음식점 이력", "Restaurant History"],
  cafe: ["카페 이력", "Cafe History"],
  road: ["주요 도로", "Main Road"],
  view: ["수변 조망", "Water View"],
  no_view: ["조망 없음", "No View"],
  picked: ["선택 위치", "Selected Place"],
  unnamed: ["선택 위치", "Selected Place"],
  compare: ["비교 추가", "Add to Comparison"],
  among: ["경기 교외 도로변 {man}만 지점 기준", "Basis: {points} Rural Roadside Points"],
  walk: ["아파트 도보 상권", "Apartment Walking Area"],
  far: ["도로 {m} 밖", "Outside {m} of a Road"],
  out: ["분석 범위 밖", "Outside the Study Area"],
  rank_1km: ["반경 1km 내 순위", "Rank Within 1 km"],
  lift: ["평균 대비 개업 비율", "Opening Rate vs. Average"],
  apartments: ["아파트 거리", "Apartment Distance"],
  next_road: ["최근접 도로", "Nearest Road"],
  next_score: ["최근접 도로변 점수", "Nearest Roadside Score"],
  large_3km: ["반경 3km 대형카페", "Large Cafes Within 3 km"],
  in_business: ["영업 중", "In Business"],
  open_close: ["{year}년 이후 개업 · 폐업", "Openings · Closures Since {year}"],
  around: ["주변 · 직선거리", "Surroundings · Straight-Line Distance"],
  off_road: ["도로 거리 {m} · 최근접 도로변 점수", "Road Distance {m} · Nearest Roadside Score"],
  uncertain: ["주소 위치 오차 약 {m} · 핀 이동 가능", "Address Error About {m} · Movable Pin"],
  land_records: ["토지이음", "Land Use (in Korean)"],
  sale_prices: ["실거래가 공개시스템", "Sale Prices (in Korean)"],

  // Comparison table
  place: ["위치", "Place"],
  within_1km: ["1km 내 순위", "Rank Within 1 km"],
  large_near: ["3km 대형카페", "Large Cafes, 3 km"],
  remove: ["비교 삭제", "Remove"],

  // Maps
  site_map: ["주변 지도", "Surroundings Map"],
  score_map: ["입지 점수 지도", "Location Score Map"],
  range: ["지도 범위", "Map Range"],
  area: ["주변", "Area"],
  close_up: ["확대", "Close-Up"],
  angle: ["지도 각도", "Map Angle"],
  solid: ["입체", "3D"],
  plane: ["평면", "Flat"],
  controls: ["지도 조작", "Map Controls"],
  zoom_in: ["가까이", "Zoom In"],
  zoom_out: ["멀리", "Zoom Out"],
  turn_left: ["왼쪽으로 회전", "Rotate Left"],
  turn_right: ["오른쪽으로 회전", "Rotate Right"],
  enlarge: ["지도 크게 보기", "Enlarge the Map"],
  details: ["자세히 보기", "Details"],
  height: ["해발 {m}", "Elevation {m}"],
  bands: ["점수 구간", "Score Bands"],
  lift_short: ["평균 대비 개업 비율", "Opening Rate"],
  open: ["영업", "Open"],
  closed: ["폐업", "Closed"],
  show_cafes: ["대형카페 표시", "Large Cafe Display"],
  cafe_open: ["{from}년 개업 · {area} · 영업 중", "{from} Opening · {area} · In Business"],
  cafe_closed: ["{from}년 개업 · {area} · {to}년 폐업", "{from} Opening · {area} · {to} Closure"],

  // Figures
  about: ["{name} 설명", "{name} Description"],
  large: ["대형카페", "Large Cafes"],
  small: ["소형카페", "Small Cafes"],
  roadside: ["도로변 전체", "All Roadside"],
  interval: ["90% {range}", "90% {range}"],
  points: ["{n}점", "{n}"],
  period: ["{from}~{to}년 개업 {n}곳", "{n} Openings, {from}–{to}"],
  former: ["음식점 이력 부지 입점", "Openings on Former Restaurant Sites"],
  former_sub: [
    "200m 이내 {near} · 도로변 전체 {road}",
    "Within 200 m: {near} · All Roadside: {road}",
  ],
  hits: ["점수 상위 10% 입지 적중", "Top 10% Score Hit Rate"],
  hits_sub: ["무작위 10%", "Random: 10%"],
  kept: ["상위 5% 입지 5년 유지율", "5-Year Survival Rate of Top 5% Sites"],
  kept_sub: ["그 외 {range}%", "Others: {range}%"],
  why_sub: ["대형카페 {n}곳과 도로변 전체의 비교", "Comparison of {n} Large Cafes and All Roadside Points"],
  mean_random: [
    "개업지 평균 백분위 · 무작위 50",
    "Mean Percentile of Actual Openings · Random: 50",
  ],
  mean_interval: [
    "개업지 평균 백분위 · 90% 구간",
    "Mean Percentile of Actual Openings · 90% Interval",
  ],
  by_factor: ["요인별 예측 점수", "Prediction Score by Factor"],
  all_factors: ["4개 요인", "Four Factors"],
  food_only: ["음식점 이력 단독", "Restaurant History Only"],
  building_only: ["건물 인접 단독", "Building Proximity Only"],
  conditions: ["요인별 해당 비율", "Matching Share by Factor"],
  ratio: ["배율", "Ratio"],
  food_near: ["음식점 이력 부지 50m 이내", "Former Restaurant Site Within 50 m"],
  cafe_near: ["카페 이력 부지 200m 이내", "Former Cafe Site Within 200 m"],
  road_near: ["주요 도로 50m 이내", "Main Road Within 50 m"],
  view_top: ["수변 조망 동네 상위 20%", "Water View in Local Top 20%"],
  view_lift: ["수변 조망 상위 20% 입점 배율", "Opening Ratio at Top 20% Water Views"],
  view_lift_sub: ["도로변 전체 대비 · 90% 구간", "vs. All Roadside · 90% Interval"],
  trust_sub: ["{period} · 전년도까지 자료로 예측", "{period} · Prediction From Prior-Year Data"],
  deciles: ["점수 구간별 신규 대형카페 비율", "New Large Cafe Share by Score Band"],
  deciles_sub: ["도로변 10분위", "Roadside Deciles"],
  top_range: ["상위 {range}%", "Top {range}%"],
  new_share: ["신규 대형카페 비율", "of New Large Cafes"],
  random: ["무작위 10%", "Random: 10%"],
  by_model: ["모델별 예측 점수", "Prediction Score by Model"],
  seoul: ["서울 접근성", "Seoul Accessibility"],
  cafes: ["주변 카페 수", "Nearby Cafe Count"],
  grid: ["격자 모델 (21개)", "Grid Model (21)"],
  spot: ["입지 모델 (4개)", "Location Model (4)"],
  harder: ["조건별 예측 점수", "Prediction Score by Condition"],
  same_city: ["동일 시군 내 비교", "Same-City Comparison"],
  fresh: ["음식점 이력 외 부지", "Sites Without Restaurant History"],
  same_1km: ["반경 1km 내 비교", "Comparison Within 1 km"],
  sparse: ["카페 희소 지역", "Cafe-Sparse Areas"],
  after_sub: [
    "유지율: 카페 업종 유지 비율 · 1년 내 카페 승계 포함",
    "Survival Rate: Cafe Retention · 1-Year Succession Included",
  ],
  by_year: ["연도별 신규 대형카페", "New Large Cafes by Year"],
  by_year_sub: ["{year}년 {date} 기준 {n}곳", "{n} in {year}, as of {date}"],
  year: ["{year}년", "{year}"],
  as_of: ["({date} 기준)", "(as of {date})"],
  survival: ["점수 구간별 5년 유지율", "5-Year Survival Rate by Score Band"],
  survival_sub: ["{from}년 이후 개업 {n}곳 · 90% 구간", "{n} Openings Since {from} · 90% Interval"],
  all_large: ["전체 대형카페", "All Large Cafes"],
  kept_3: ["3년 유지율", "3-Year Survival Rate"],
  kept_5: ["5년 유지율", "5-Year Survival Rate"],
  new_building: ["신축 건물 비율", "New Building Share"],
  sizes: ["면적 중앙값", "Median Area"],
  lot: ["대지", "Lot"],
  building: ["건물", "Building"],
  cafe_area: ["카페", "Cafe"],
  sqm: ["㎡", "m²"],
};

const LANGUAGES = ["en", "ko"],
  EXAMPLES = ["파주시 탄현면 헤이리마을길 82", "남양주시 조안면 다산로 767", "광주시 남종면 분원리 65"];
let LANG = new URLSearchParams(location.search).get("lang");
if (!LANGUAGES.includes(LANG)) LANG = LANGUAGES[0];

/** Fills in the {names}, and keeps a number and its unit on one line */
const insert = (text, values) =>
  text
    .replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all)
    .replace(/(\d) (k?m)\b/g, "$1\u00a0$2");
const korean = () => LANG === "ko",
  word = (name, values = {}) => insert(WORDS[name][korean() ? 0 : 1], values),
  fromTo = (...ends) => ends.join(korean() ? "~" : "–\u2060"), // no line break after the dash
  unit = (value, name) => value + (korean() ? "" : "\u00a0") + name;

const hintAddress = () =>
  (document.querySelector("#q").placeholder =
    document.body.dataset.view === "site"
      ? word("address")
      : [word("example"), ...EXAMPLES].join("\n"));

/** Text that is part of page.html, and which language is on */
function translate() {
  const all = name => document.querySelectorAll(`[data-${name}]`);
  document.documentElement.lang = LANG;
  document.title = word("title");
  // no line starts with a dot
  for (const e of all("word")) e.textContent = word(e.dataset.word).replaceAll(" ·", "\u00a0·");
  for (const e of all("label")) e.setAttribute("aria-label", word(e.dataset.label));
  hintAddress();
  for (const link of document.querySelectorAll("#lang a")) {
    link.classList.toggle("on", link.lang === LANG);
    link.setAttribute("aria-current", link.lang === LANG);
  }
}
translate();
