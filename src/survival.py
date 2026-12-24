"""카페 자리의 유지 기간

폐업 1년 안에 같은 자리에서 절반 이상 면적의 카페가 개업하면 유지로 간주
"""

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

from stats import cluster_weights

GAP, RADIUS, MIN_RATIO = pd.Timedelta(days=365), 40.0, 0.5


def site_spells(ev: pd.DataFrame, S: pd.DataFrame) -> pd.DataFrame:
    """개업별 승계 포함 종료일"""
    shops = S[S["is_cafe"] & S["x"].notna() & (S["site_id"] == S["store_id"])]
    shops = shops.reset_index(drop=True)
    tree, parcels = cKDTree(shops[["x", "y"]].to_numpy()), shops.groupby("parcel_key").indices
    used, rows = set(), []
    for e in ev.sort_values("open_date").itertuples():
        if e.store_id in used:
            continue
        used.add(e.store_id)
        near = {*tree.query_ball_point([e.x, e.y], RADIUS), *parcels.get(e.parcel_key, [])}
        near = shops.iloc[sorted(near)]
        near = near[near["site_area"] >= MIN_RATIO * e.site_area]
        now = e
        while now.closed:
            heirs = near[
                ~near["store_id"].isin(used)
                & (near["open_date"] > now.open_date)
                & (near["open_date"] <= now.end + GAP)
                & (near["end"] > now.end)
            ]
            if heirs.empty:
                break
            now = next(heirs.sort_values("open_date", kind="stable").itertuples())
            used.add(now.store_id)
        rows.append((e.Index, now.end, now.closed))
    ends = pd.DataFrame(rows, columns=["index", "site_end", "site_closed"]).set_index("index")
    return ev.loc[ends.index].join(ends)


def observe(d: pd.DataFrame, until: pd.Timestamp) -> pd.DataFrame:
    """관찰 종료일까지의 기간(년)과 종료 여부"""
    d = d[d["open_date"] < until]
    days = (d["site_end"].clip(upper=until) - d["open_date"]).dt.days.clip(lower=1)
    return d.assign(time=days / 365.25, event=d["site_closed"] & (d["site_end"] < until))


def kaplan_meier(time: np.ndarray, event: np.ndarray, at, weight=None) -> np.ndarray:
    weight = np.ones(len(time)) if weight is None else weight
    t, i = np.unique(time, return_inverse=True)
    ended, left = np.bincount(i, weight * event, len(t)), np.bincount(i, weight, len(t))
    at_risk = left[::-1].cumsum()[::-1]
    hazard = np.divide(ended, at_risk, out=np.zeros_like(ended), where=at_risk > 0)
    return np.r_[1.0, np.cumprod(1 - hazard)][np.searchsorted(t, at, side="right")]


def retention(d: pd.DataFrame, years=(1, 3, 5), n_boot: int = 500) -> dict:
    """연차별 유지율(%)과 90% 구간"""
    time, event, rng = d["time"].to_numpy(), d["event"].to_numpy(), np.random.default_rng(0)
    city = d["city"].to_numpy()
    draws = [kaplan_meier(time, event, years, cluster_weights(city, rng)) for _ in range(n_boot)]
    rate = np.vstack([kaplan_meier(time, event, years), *np.percentile(draws, [5, 95], axis=0)])
    return {y: (rate[:, i] * 100).tolist() for i, y in enumerate(years)}
