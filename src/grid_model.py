"""For comparison: a Poisson model on a 300 m grid with 21 variables"""

from typing import Self

import geopandas as gpd
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree
from sklearn.linear_model import PoissonRegressor

import geo
from config import OUT, START, WALK
from openings import openings

SPACING = 300.0
MAX_SNAP = 150.0
STATIC = [
    "water_ha", "forest_ha", "hill_ha", "vis_frac", "open_deg", "prominence_m", "water_dist_m",
    "drive_min_city", "drive_min_ic", "road_dist", "slope_deg", "lu_farm", "lu_park", "lu_forest",
    "n_tourism_5km", "n_stay_5km", "apt_3km", "apt_10km", "apt_dist",
]  # fmt: skip
LOG = [
    "water_ha", "forest_ha", "hill_ha", "water_dist_m", "road_dist", "n_tourism_5km",
    "n_stay_5km", "apt_3km", "apt_10km", "apt_dist",
]  # fmt: skip


def build_cells() -> pd.DataFrame:
    """Rural grid cells, each with a point on the road and its variables"""
    path = OUT / "cells.parquet"
    if path.exists():
        return pd.read_parquet(path)
    areas = geo.suburbs()
    x0, y0, x1, y1 = areas.total_bounds
    gx, gy = np.meshgrid(
        np.arange(x0 + SPACING / 2, x1, SPACING), np.arange(y0 + SPACING / 2, y1, SPACING)
    )
    points = gpd.GeoDataFrame(geometry=gpd.points_from_xy(gx.ravel(), gy.ravel()), crs=geo.CRS)
    joined = gpd.sjoin(points, areas, how="inner", predicate="within")
    center = np.c_[joined.geometry.x, joined.geometry.y]
    access = geo.Access()
    node, distance = access.snap(center)
    keep = distance <= MAX_SNAP
    xy = access.xy[node[keep]]

    C = pd.DataFrame({"cx": center[keep, 0], "cy": center[keep, 1], "x": xy[:, 0], "y": xy[:, 1]})
    C["city"] = geo.city(joined["sggnm"][keep]).to_numpy()
    main_roads = cKDTree(geo.road_vertices(geo.MAIN_ROADS, 50))
    apartments = geo.apartments()
    C["road_dist"], C["apt_dist"] = main_roads.query(xy)[0], apartments.query(xy)[0]
    for km in (3, 10):
        C[f"apt_{km}km"] = apartments.query_ball_point(xy, km * 1000, return_length=True)
    parts = [geo.Viewshed().features(xy), access.features(xy), geo.surroundings(xy)]
    C = pd.concat([C, *parts], axis=1)
    C.to_parquet(path, index=False)
    return C


def nearby(shops: pd.DataFrame, xy: np.ndarray, day: pd.Timestamp, radius: float) -> np.ndarray:
    """Number of shops in business on that day"""
    on = shops[(shops["open_date"] < day) & (shops["end"] > day)]
    if on.empty:
        return np.zeros(len(xy))
    return cKDTree(on[["x", "y"]].to_numpy()).query_ball_point(xy, radius, return_length=True)


class Panel:
    """Cells beyond walking distance of apartments, openings of large cafes, yearly variables"""

    def __init__(self, S: pd.DataFrame):
        cells = build_cells()
        self.S = S
        self.cells = cells[cells["apt_dist"] > WALK].reset_index(drop=True)
        self.walk_cells = cells[cells["apt_dist"] <= WALK].reset_index(drop=True)
        self.tree = cKDTree(self.cells[["cx", "cy"]].to_numpy())
        self.large = openings(S)
        self.events = self.locate(self.large[~self.large["walk_in"]])
        self.last = int(S["open_date"].max().year)
        self.years = np.arange(START, self.last + 1)
        self.cafes = S[S["is_cafe"] & S["x"].notna()]

        X = self.cells[STATIC].astype(float)
        X = X.fillna(X.median())
        X[LOG] = np.log1p(X[LOG])
        self.static = X.to_numpy()
        medium, xy = openings(S, 150), self.cells[["x", "y"]].to_numpy()
        self.dynamic = {}
        for year in self.years:
            day = pd.Timestamp(f"{year}-01-01")
            counts = nearby(self.cafes, xy, day, 2000), nearby(medium, xy, day, 3000)
            self.dynamic[int(year)] = np.log1p(np.column_stack(counts))

    def locate(self, ev: pd.DataFrame) -> pd.DataFrame:
        cell = self.tree.query(ev[["x", "y"]].to_numpy())[1]
        return ev.assign(cell=cell, city=self.cells["city"].to_numpy()[cell])

    def features(self, cell: np.ndarray, year: np.ndarray) -> np.ndarray:
        dynamic = np.empty((len(cell), 2))
        for y in np.unique(year):
            dynamic[year == y] = self.dynamic[y][cell[year == y]]
        return np.column_stack([self.static[cell], dynamic])


class GridModel:
    """Poisson point process with a background sample"""

    def __init__(self, panel: Panel, penalty: float = 8.0, background: int = 60_000):
        self.panel, self.penalty, self.background = panel, penalty, background

    def fit(self, events: pd.DataFrame, before: int) -> Self:
        rng, n = np.random.default_rng(0), len(self.panel.cells)
        years = np.arange(START, before)
        e = events[events["year"] < before]
        cell = np.r_[e["cell"].to_numpy(), rng.choice(n, self.background)]
        year = np.r_[e["year"].to_numpy(), rng.choice(years, self.background)]
        hit = np.arange(len(cell)) < len(e)
        weight = np.where(hit, 1.0, n * len(years) / self.background)

        X = self.panel.features(cell, year)
        self.mean, self.std = X[~hit].mean(0), X[~hit].std(0) + 1e-9
        trend = np.column_stack([year - 2015, (year - 2015) ** 2 / 10])
        model = PoissonRegressor(
            alpha=self.penalty / weight.sum(), solver="newton-cholesky", max_iter=200, tol=1e-7
        )
        X = np.column_stack([trend, (X - self.mean) / self.std])
        self.coef = model.fit(X, hit.astype(float), sample_weight=weight).coef_[2:]
        return self

    def score(self, year: int) -> np.ndarray:
        n = len(self.panel.cells)
        X = self.panel.features(np.arange(n), np.full(n, year))
        return (X - self.mean) / self.std @ self.coef
