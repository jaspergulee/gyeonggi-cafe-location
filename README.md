# 경기도 교외 대형카페 입지 분석

읍·면 도로변 51만 지점의 대형카페 개업 가능성 평가

**[대시보드](https://GITHUB_ID.github.io/gyeonggi-cafe-location/)** | [분석 노트북](analysis.ipynb)

![대시보드](docs/screenshot.png)

## 주요 결과

| 항목 | 결과 | 비교 기준 |
|---|---|---|
| 개업지 평균 백분위 (2021~2026년, 380곳) | 86.2 (90% 구간 83.6~88.5) | 무작위 50 |
| 점수 상위 10% 도로변의 개업 비율 | 58% | 무작위 10% |
| 음식점 이력 부지 200m 이내 입점 | 89% | 도로변 전체 37% |

- 음식점 이력 부지까지의 거리가 가장 강한 요인: 단독 84.9점
- 단순한 모델의 우위: 4개 요인 86.2점, 21개 변수 격자 모델 76.8점
- 수변 조망 상위 20% 입점 배율: 대형 1.3배, 소형 0.8배
- 상위 5% 입지의 5년 유지율 67%, 그 외 75~77%: 개업 가능성과 운영 성과의 구분 필요

## 대시보드 기능

- 주소, 좌표, 지도 클릭 기반 입지 점수 조회
- 최대 20곳 동시 비교
- 요인별 순위와 반경 3km 대형카페 현황

## 분석 방법

| 단계 | 내용 |
|---|---|
| 대상 | 읍·면 소재 200㎡ 이상 독립 카페, 아파트 300m 밖 |
| 카페 판별 | 업태, 상호 규칙, 상호 n-gram 모델, LLM 교차 판정 |
| 후보지 | 도로변 60m 간격 지점 |
| 요인 | 음식점 이력 부지 거리, 카페 이력 부지 거리, 주요 도로 거리, 수변 조망 순위 |
| 모델 | 조건부 로짓: 반경 1km 후보 중 실제 개업지 선택 |
| 검증 | 전년도까지 학습, 당해 개업지 예측, 시군 단위 부트스트랩 |

## 자료

| 자료 | 제공 | 저장 위치 |
|---|---|---|
| 일반·휴게음식점, 제과점 인허가 (경기, 서울) | [행정안전부](https://www.data.go.kr) | `data/licenses/{gyeonggi,seoul}/` |
| 상가(상권)정보 (경기, 서울) | [소상공인시장진흥공단](https://www.data.go.kr/data/15083033/fileData.do) | `data/shops/` |
| 건축물대장 표제부, 법정동코드 | 국토교통부, 행정안전부 | `data/building/`, `data/codes/` |
| 행정동 경계 | [admdongkor](https://github.com/vuski/admdongkor) | `data/geo/` |
| 도로, 건물, 토지이용 | [OpenStreetMap, Geofabrik](https://download.geofabrik.de/asia/south-korea/index.html) | `data/osm/` |
| 표고 | [Copernicus DEM 30m](https://registry.opendata.aws/copernicus-dem/) | `data/dem/` |

원자료와 상호가 포함된 판별용 라벨(`data/labels/`)은 저장소에서 제외

## 구성

```
index.html            대시보드
analysis.ipynb        분석 노트북
src/
  licenses.py         인허가 정제
  shops.py            상가정보 대조
  classify.py         카페 판별
  stores.py           가게 단위 통합
  geo.py              지형, 도로망, 토지이용
  openings.py         개업 추출
  spot_model.py       입지 모델
  grid_model.py       비교용 격자 모델
  survival.py         유지율
  evaluate.py         전진 검증
  dashboard.py        대시보드 생성
tests/
```

## 실행

```bash
uv sync
uv run pytest                      # 자료 불필요
uv run python src/prepare.py       # 자료 정제
uv run python src/spot_model.py    # 도로변 지점과 조망 계산
uv run python src/evaluate.py      # 검증
uv run python src/dashboard.py     # 대시보드
```
