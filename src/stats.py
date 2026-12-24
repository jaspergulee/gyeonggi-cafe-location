"""백분위와 시군 단위 부트스트랩"""

import numpy as np
import pandas as pd


def percentile(score: np.ndarray, index=None, by=None) -> np.ndarray:
    """전체 또는 집단 내 백분위 (0~100, 동점은 중간값)"""
    if by is not None:
        out = np.empty(len(score))
        for g in np.unique(by):
            out[by == g] = percentile(score[by == g])
        return out if index is None else out[index]
    ordered, s = np.sort(score), score if index is None else score[index]
    rank = np.searchsorted(ordered, s, "left") + np.searchsorted(ordered, s, "right")
    return rank / 2 / len(ordered) * 100


def cluster_weights(group: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """집단 복원추출 1회의 행별 가중치"""
    _, i = np.unique(group, return_inverse=True)
    n = i.max() + 1
    return np.bincount(rng.integers(0, n, n), minlength=n)[i].astype(float)


def mean_interval(d: pd.DataFrame, columns: list[str], n: int = 2000) -> pd.DataFrame:
    """평균과 90% 구간"""
    g = d.groupby("city")
    size = g.size().to_numpy()
    pick = np.random.default_rng(1).integers(0, len(size), (n, len(size)))
    rows = {}
    for c in columns:
        draws = g[c].sum().to_numpy()[pick].sum(1) / size[pick].sum(1)
        rows[c] = [d[c].mean(), *np.percentile(draws, [5, 95])]
    return pd.DataFrame(rows, index=["mean", "lo", "hi"]).T
