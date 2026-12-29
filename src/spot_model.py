"""Location model: a conditional logit over roadside points set every 60 m

For each opening, the candidates are all roadside points within 1 km, and the model predicts which
one was chosen
"""

import sys
from concurrent.futures import ProcessPoolExecutor
from typing import Self

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from scipy.spatial import cKDTree

import geo
from config import NEAR, OUT, WALK
from grid_model import Panel
from openings import food_places

STEP = 60.0
SNAP = 100.0  # farthest an opening can be from its roadside point (m)
FAR = 5000.0  # cap on the distances (m)
MIN_WATER, MIN_POINTS = 1.0, 20
FEATURES = ["food", "cafe", "road", "view"]


def road_points() -> pd.DataFrame:
    """Rural roadside points beyond walking distance of apartments"""
    kinds = [k for k in geo.SPEED if not k.startswith("motorway")]
    p, areas = geo.road_vertices(kinds, STEP), geo.suburbs()
    inside = areas.geometry.union_all()
    shapely.prepare(inside)
    p = p[shapely.contains_xy(inside, p[:, 0], p[:, 1])]
    p = p[geo.apartments().query(p)[0] > WALK]
    _, first = np.unique(np.floor(p / 40).astype(np.int64), axis=0, return_index=True)
    p = p[np.sort(first)]
    points = gpd.GeoDataFrame(geometry=gpd.points_from_xy(p[:, 0], p[:, 1]), crs=geo.CRS)
    joined = gpd.sjoin(points, areas, how="left", predicate="intersects")
    joined = joined[~joined.index.duplicated()]
    city = geo.city(joined["sggnm"]).to_numpy()
    return pd.DataFrame(
        {"x": p[:, 0], "y": p[:, 1], "town": joined["adm_nm"].to_numpy(), "city": city}
    )


def water_area(xy: np.ndarray) -> np.ndarray:
    return geo.Viewshed(rays=360).water_area(xy)


def view_rank(xy: np.ndarray, water: np.ndarray, points: np.ndarray, points_water: np.ndarray):
    """Percentile of the water view among roadside points within 1 km"""
    tree, out = cKDTree(points), np.full(len(xy), np.nan)
    for start in range(0, len(xy), 20_000):
        near = tree.query_ball_point(xy[start : start + 20_000], NEAR, workers=-1)
        for i, j in enumerate(near, start):
            if len(j) < MIN_POINTS:
                continue
            others = points_water[j]
            if max(others.max(), water[i]) >= MIN_WATER:
                below, tied = (others < water[i]).sum(), (others == water[i]).sum()
                out[i] = (below + tied / 2) / len(j) * 100
    return out


def load_points(workers: int = 4) -> pd.DataFrame:
    path = OUT / "road_points.parquet"
    if path.exists():
        return pd.read_parquet(path)
    V = road_points()
    xy, water = V[["x", "y"]].to_numpy(), np.empty(len(V))
    with ProcessPoolExecutor(workers) as pool:
        parts = pool.map(water_area, [xy[k::workers] for k in range(workers)])
        for k, part in enumerate(parts):
            water[k::workers] = part
    V["water_ha"] = water.astype(np.float32)
    water = V["water_ha"].to_numpy(float)
    V["view_rank"] = view_rank(xy, water, xy, water).astype(np.float32)
    V.to_parquet(path, index=False)
    return V


class Spots:
    """Roadside points and their features at a given time"""

    def __init__(self, panel: Panel):
        self.panel, self.points = panel, load_points()
        self.xy = self.points[["x", "y"]].to_numpy()
        self.tree = cKDTree(self.xy)
        self.cell = panel.tree.query(self.xy, workers=-1)[1]
        self.road = self.distance(geo.road_vertices(geo.MAIN_ROADS, 20))
        self.view = ((self.points["view_rank"] - 50) / 50).fillna(0).to_numpy(float)
        self.cache = {}

    def distance(self, places: np.ndarray) -> np.ndarray:
        d = cKDTree(places).query(self.xy, workers=-1)[0]
        return np.log1p(np.minimum(d, FAR))

    def features(self, year: int | None = None) -> np.ndarray:
        """As of January 1 of the year. None: as of the last day in the data"""
        if year not in self.cache:
            now = self.panel.S["end"].max() - pd.Timedelta(days=1)
            day = now if year is None else pd.Timestamp(f"{year}-01-01")
            food, cafe = (
                d.loc[d["open_date"] < day, ["x", "y"]].to_numpy()
                for d in (food_places(), self.panel.cafes)
            )
            columns = [self.distance(food), self.distance(cafe), self.road, self.view]
            self.cache[year] = np.column_stack(columns)
        return self.cache[year]


class SpotModel:
    def __init__(self, spots: Spots, events: pd.DataFrame, penalty: float = 2.0):
        self.spots, self.penalty = spots, penalty
        distance, point = spots.tree.query(events[["x", "y"]].to_numpy())
        ev = events.assign(point=point)[distance <= SNAP].reset_index(drop=True)
        near = spots.tree.query_ball_point(ev[["x", "y"]].to_numpy(), NEAR, return_sorted=True)
        self.openings, self.events = events, ev
        self.size = np.array([len(j) for j in near])
        self.start = np.r_[0, np.cumsum(self.size)[:-1]]
        self.candidates = np.concatenate(near).astype(int)
        self.chosen = self.candidates == np.repeat(ev["point"].to_numpy(), self.size)
        self.X = np.empty((len(self.candidates), len(FEATURES)))
        year = np.repeat(ev["year"].to_numpy(), self.size)
        for y in np.unique(year):
            self.X[year == y] = spots.features(int(y))[self.candidates[year == y]]

    def fit(self, before: int | None = None) -> Self:
        """Learns from openings before that year. Ridge penalty, Newton's method"""
        year = self.events["year"].to_numpy()
        use = np.ones(len(year), bool) if before is None else year < before
        rows, size = np.repeat(use, self.size), self.size[use]
        X, chosen, start = self.X[rows], self.chosen[rows], np.r_[0, np.cumsum(size)[:-1]]
        self.mean, self.std = X.mean(0), X.std(0) + 1e-9
        Z, b = (X - self.mean) / self.std, np.zeros(X.shape[1])
        for _ in range(30):
            u = Z @ b
            p = np.exp(u - np.repeat(np.maximum.reduceat(u, start), size))
            p /= np.repeat(np.add.reduceat(p, start), size)
            expected = np.add.reduceat(p[:, None] * Z, start, axis=0)
            gradient = (Z[chosen] - expected).sum(0) - self.penalty * b
            hessian = (p[:, None] * Z).T @ Z - expected.T @ expected
            step = np.linalg.solve(hessian + self.penalty * np.eye(len(b)), gradient)
            b += step
            if np.abs(step).max() < 1e-7:
                break
        self.coef = b
        return self

    def score(self, year: int | None = None) -> np.ndarray:
        return (self.spots.features(year) - self.mean) / self.std @ self.coef

    def rank_nearby(self, score: np.ndarray) -> np.ndarray:
        """Percentile of each opening among its candidates within 1 km"""
        s = score[self.candidates]
        own = np.repeat(s[self.chosen], self.size)
        below = np.add.reduceat((s < own) + (s == own) / 2, self.start)
        return below / self.size * 100


if __name__ == "__main__":
    load_points(int(sys.argv[1]) if len(sys.argv) > 1 else 4)
