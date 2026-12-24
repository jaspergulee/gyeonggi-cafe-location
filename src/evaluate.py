"""연도별 전진 검증과 결과 요약

uv run python src/evaluate.py
"""

import json

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree
from scipy.stats import rankdata

import buildings
import stores
from config import NEAR, OUT
from geo import OSM
from grid_model import GridModel, Panel
from openings import food_places, openings, previous, reregistered
from spot_model import SpotModel, Spots, view_rank, water_area
from stats import mean_interval, percentile
from survival import GAP, observe, retention, site_spells

TEST_FROM, RECENT_FROM = 2021, 2018
BANDS = {"상위 1%": 99, "1~5%": 95, "5~10%": 90, "10~25%": 75, "하위 75%": 0}
CONDITIONS = {"food": 50, "cafe": 200, "road": 50, "view": 80}  # 거리(m), 조망 백분위
MODELS = ["spot", "grid", "cafes", "seoul", "food", "building"]


def load() -> tuple[Panel, Spots, SpotModel]:
    panel = Panel(stores.load())
    spots = Spots(panel)
    events = panel.events[~reregistered(panel.events)].reset_index(drop=True)
    return panel, spots, SpotModel(spots, events)


def forward_scores(model: SpotModel, first: int = 2012) -> dict[int, np.ndarray]:
    """연도별 전년까지 학습한 점수"""
    return {t: model.fit(t).score(t) for t in range(first, model.spots.panel.last + 1)}


def backtest(model: SpotModel, scores: dict[int, np.ndarray]) -> pd.DataFrame:
    """개업지별 백분위와 비교 모델 백분위"""
    spots, panel = model.spots, model.spots.panel
    buildings_xy = pd.read_parquet(OSM / "buildings.parquet", columns=["x", "y"]).to_numpy()
    to_building = cKDTree(buildings_xy).query(spots.xy, workers=-1)[0]
    to_seoul = panel.cells["drive_min_city"].to_numpy()[spots.cell]
    city = spots.points["city"].to_numpy()
    parts = []
    for t in range(TEST_FROM, panel.last + 1):
        now = (model.events["year"] == t).to_numpy()
        ev, X = model.events[now], spots.features(t)
        point, cafes = ev["point"].to_numpy(), panel.dynamic[t][:, 0]
        values = {
            "spot": scores[t],
            "grid": GridModel(panel).fit(model.openings, t).score(t)[spots.cell],
            "cafes": cafes[spots.cell],
            "seoul": -to_seoul,
            "food": -X[:, 0],
            "building": -to_building,
        }
        parts.append(
            ev.assign(
                **{name: percentile(v, point) for name, v in values.items()},
                same_city=percentile(scores[t], point, city),
                within_1km=model.rank_nearby(scores[t])[now],
                n_cafes=np.expm1(cafes[ev["cell"]]).round(),
                food_m=np.expm1(X[point, 0]),
                food_200m=(np.expm1(X[:, 0]) <= 200).mean() * 100,
            )
        )
    return pd.concat(parts, ignore_index=True)


def accuracy(d: pd.DataFrame) -> dict:
    share = lambda edges: np.histogram(d["spot"], edges)[0] / len(d) * 100
    edges = np.array([*sorted(BANDS.values()), 100.001])
    lift = share(edges) / np.diff(edges)
    reused = np.array([len(g) > 0 for g in previous(d, food_places())])
    fresh, sparse = d[~reused], d[d["n_cafes"] <= 2]
    return {
        "n": len(d),
        "from": TEST_FROM,
        "models": mean_interval(d, MODELS).T.to_dict("list"),
        "deciles": share(np.r_[np.arange(0, 100, 10), 100.001])[::-1].tolist(),
        "bands": [
            {"label": k, "from": v, "lift": x} for (k, v), x in zip(BANDS.items(), lift[::-1])
        ],
        "same_city": d["same_city"].mean(),
        "within_1km": d["within_1km"].mean(),
        "reused": reused.mean() * 100,
        "fresh": {
            "n": len(fresh),
            "score": fresh["spot"].mean(),
            "food_200m": (fresh["food_m"] <= 200).mean() * 100,
            "road_food_200m": fresh["food_200m"].mean(),
        },
        "sparse": {"n": len(sparse), "score": sparse["spot"].mean()},
    }


def meets(key: str, x: np.ndarray) -> np.ndarray:
    limit = CONDITIONS[key]
    return (x + 1) * 50 >= limit if key == "view" else np.expm1(x) <= limit + 0.5


def conditions(model: SpotModel) -> dict:
    """입지 요인별 해당 비율: 개업지와 도로변 전체"""
    recent = (model.events["year"] >= RECENT_FROM).to_numpy()
    ev, X = model.events[recent], model.X[model.chosen][recent]
    years = ev["year"].value_counts().sort_index()
    rows = []
    for j, key in enumerate(CONDITIONS):
        d = ev.assign(hit=meets(key, X[:, j]) * 100.0)
        share, lo, hi = mean_interval(d, ["hit"]).loc["hit"]
        road = [meets(key, model.spots.features(t)[:, j]).mean() * 100 for t in years.index]
        road = np.average(road, weights=years)
        rows.append({"key": key, "open": share, "lo": lo, "hi": hi, "road": road})
    return {"n": len(ev), "rows": rows}


def view_lift(spots: Spots, ev: pd.DataFrame, n_boot: int = 4000) -> list[float]:
    """조망 상위 20% 입점 배율과 90% 구간"""
    xy, water = ev[["x", "y"]].to_numpy(), spots.points["water_ha"].to_numpy(float)
    rank = view_rank(xy, water_area(xy), spots.xy, water)
    ev, xy, rank = ev[~np.isnan(rank)], xy[~np.isnan(rank)], rank[~np.isnan(rank)]
    top = lambda w: ((rankdata(w) - 0.5) / len(w) >= 0.8).mean()
    expected = np.array([top(water[j]) for j in spots.tree.query_ball_point(xy, NEAR)])
    city = pd.Categorical(ev["city"]).codes
    real, chance = np.bincount(city, rank >= 80), np.bincount(city, expected)
    pick = np.random.default_rng(0).integers(0, len(real), (n_boot, len(real)))
    draws = real[pick].sum(1) / chance[pick].sum(1)
    return [real.sum() / chance.sum(), *np.percentile(draws, [5, 95])]


def survival(panel: Panel, spots: Spots, scores: dict[int, np.ndarray]) -> dict:
    S = panel.S
    d = observe(site_spells(panel.events, S), S["end"].max() - GAP)
    distance, point = spots.tree.query(d[["x", "y"]].to_numpy())
    d["score"] = np.nan
    for t, score in scores.items():
        now = ((d["year"] == t) & (distance <= 100)).to_numpy()
        d.loc[now, "score"] = percentile(score, point[now])
    recent = d[(d["year"] >= RECENT_FROM) & d["score"].notna()]
    band = pd.cut(recent["score"], [0, 75, 95, 100.01], right=False, labels=["low", "mid", "top"])
    overall = retention(d[d["year"] >= 2010])
    return {
        "n": len(recent),
        "from": RECENT_FROM,
        "y3": overall[3],
        "y5": overall[5],
        "bands": [
            {"label": k, "n": int((band == k).sum()), "y5": retention(recent[band == k])[5]}
            for k in ("top", "mid", "low")
        ],
    }


def sizes(events: pd.DataFrame) -> dict:
    ev = events[events["year"] >= RECENT_FROM]
    b = buildings.features(ev)
    return {
        "cafe": ev["site_area"].median(),
        "land": b["land"].where(b["land"] > 0).median(),
        "building": b["building"].where(b["building"] > 0).median(),
        "new": b["new"].dropna().astype(float).mean() * 100,
    }


def main() -> None:
    panel, spots, model = load()
    scores = forward_scores(model)
    small = openings(panel.S, 1, 150)
    small = panel.locate(small[~small["walk_in"]])
    yearly = panel.events.groupby("year").size().reindex(panel.years, fill_value=0)
    results = {
        **accuracy(backtest(model, scores)),
        "conditions": conditions(model),
        "view": {"large": view_lift(spots, model.openings), "small": view_lift(spots, small)},
        "survival": survival(panel, spots, scores),
        "sizes": sizes(panel.events),
        "yearly": {"year": panel.years.tolist(), "n": yearly.tolist()},
        "snapshot": str(panel.S["end"].max().date()),
    }
    text = json.dumps(results, ensure_ascii=False, indent=1, default=float)
    (OUT / "results.json").write_text(text, encoding="utf-8")
    m = results["models"]["spot"]
    print(f"평균 백분위 {m[0]:.1f} (90% {m[1]:.1f}~{m[2]:.1f}), 개업 {results['n']}건")


if __name__ == "__main__":
    main()
