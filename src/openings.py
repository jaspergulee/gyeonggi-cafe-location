"""Openings of large cafes, and restaurants that stood on the site before"""

from functools import cache

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

import geo
from config import MIN_AREA, OUT, START, WALK
from shops import core_name, similarity


def openings(S: pd.DataFrame, min_area: float = MIN_AREA, max_area: float = np.inf) -> pd.DataFrame:
    """Openings of independent rural cafes. walk_in: within walking distance of apartments"""
    e = S[
        (S["site_id"] == S["store_id"])
        & S["lon"].notna()
        & S["is_cafe"]
        & ~S["facility"]
        & ~S["franchise"]
        & S["suburb"]
        & (S["site_area"] >= min_area)
        & (S["site_area"] < max_area)
        & (S["open_date"] >= f"{START}-01-01")
    ]
    distance = geo.apartments().query(e[["x", "y"]].to_numpy())[0]
    return e.assign(apt_dist=distance, walk_in=distance <= WALK, year=e["open_date"].dt.year)


@cache
def food_places() -> pd.DataFrame:
    """Location and opening date of every restaurant, closed ones included"""
    columns = ["open_date", "area", "name", "parcel_key", "x", "y"]
    d = pd.read_parquet(OUT / "licenses.parquet", columns=columns)
    return d.dropna(subset=["x", "y", "open_date"]).reset_index(drop=True)


def previous(ev: pd.DataFrame, food: pd.DataFrame, radius: float = 15.0, days: int = 30):
    """Restaurants on the same site before each opening"""
    xy = food[["x", "y"]].to_numpy()
    for e, near in zip(ev.itertuples(), cKDTree(xy).query_ball_point(ev[["x", "y"]], 60)):
        g = food.iloc[near]
        same_place = (g["parcel_key"] == e.parcel_key) | (
            np.hypot(g["x"] - e.x, g["y"] - e.y) < radius
        )
        yield g[same_place & (g["open_date"] < e.open_date - pd.Timedelta(days=days))]


def reregistered(ev: pd.DataFrame) -> np.ndarray:
    """New licenses for a large restaurant that was already there under a similar name"""
    food = food_places()
    food = food[food["area"] >= MIN_AREA].reset_index(drop=True)
    return np.array(
        [
            any(similarity(core_name(name), core_name(n)) >= 0.6 for n in before["name"])
            for name, before in zip(ev["name"], previous(ev, food))
        ]
    )


def walk_cutoff(S: pd.DataFrame, n_boot: int = 200) -> dict:
    """Distance from apartments at which the share of large cafes changes

    Adjusted for the opening period, with a bootstrap over cities
    """
    grid = np.arange(100, 1001, 25)
    e = openings(S, 1)
    large = (e["site_area"] >= MIN_AREA).to_numpy(float)
    period = np.digitize(e["year"], [2013, 2017, 2020, 2023])
    distance = np.searchsorted(grid, e["apt_dist"].to_numpy())
    _, city = np.unique(geo.city(e["dong"].str.split().str[0]).astype(str), return_inverse=True)
    m = city.max() + 1
    total, hits = np.zeros((2, m, 5, len(grid) + 1))
    np.add.at(total, (city, period, distance), 1)
    np.add.at(hits, (city, period, distance), large)

    def binomial(k, n):
        p = np.divide(k, n, out=np.zeros_like(k), where=n > 0)
        value = k * np.log(np.clip(p, 1e-12, 1)) + (n - k) * np.log(np.clip(1 - p, 1e-12, 1))
        return np.where((k > 0) & (k < n), value, 0)

    def likelihood(weight):
        n, k = np.tensordot(weight, total, 1), np.tensordot(weight, hits, 1)
        n_in, k_in = np.cumsum(n, 1)[:, :-1], np.cumsum(k, 1)[:, :-1]
        n_out, k_out = n.sum(1, keepdims=True) - n_in, k.sum(1, keepdims=True) - k_in
        return (binomial(k_in, n_in) + binomial(k_out, n_out)).sum(0)

    rng = np.random.default_rng(1)
    draws = [np.bincount(rng.integers(0, m, m), minlength=m).astype(float) for _ in range(n_boot)]
    cuts = [grid[likelihood(w).argmax()] for w in draws]
    return {
        "n": len(e),
        "cutoff": int(grid[likelihood(np.ones(m)).argmax()]),
        "interval": np.percentile(cuts, [5, 95]).tolist(),
    }
