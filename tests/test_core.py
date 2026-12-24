import numpy as np
import pandas as pd
import pytest

from address import PATTERN
from buildings import parcel_number
from classify import rule_label
from licenses import normalize_name, parcel_key, parse_parcel
from shops import core_name, similarity
from spot_model import SpotModel, view_rank
from stats import percentile
from survival import kaplan_meier


def test_percentile_ties_and_groups():
    score = np.array([1.0, 2.0, 2.0, 3.0])
    assert percentile(score).tolist() == [12.5, 50, 50, 87.5]
    group = np.array(["a", "a", "b", "b"])
    assert percentile(score, by=group).tolist() == [25, 75, 25, 75]


def test_kaplan_meier():
    time, event = np.array([1.0, 2.0, 3.0, 4.0]), np.array([1, 0, 1, 0])
    assert kaplan_meier(time, event, [0.5, 1, 3]) == pytest.approx([1, 0.75, 0.375])


def test_view_rank():
    points = np.column_stack([np.arange(40) * 10.0, np.zeros(40)])
    water = np.arange(40, dtype=float)
    rank = view_rank(points[[0, 39]], water[[0, 39]], points, water)
    assert rank == pytest.approx([1.25, 98.75])
    assert np.isnan(view_rank(points[:1], np.zeros(1), points, np.zeros(40))).all()


@pytest.mark.parametrize(
    ("name", "label"),
    [
        ("강변 커피", "C"),
        ("호숫가 베이커리", "B"),
        ("스터디카페", "O"),
        ("산골 막국수", "O"),
        ("진주점", ""),
    ],
)
def test_rule_label(name, label):
    assert rule_label(pd.Series([name]))[0] == label


def test_addresses():
    parcel = parse_parcel(pd.Series(["경기도 양평군 양서면 양수리 123-4 외 1필지"]))
    assert parcel_key(parcel)[0] == "양평군|양서면 양수리|1|123|4"
    codes = {"경기도 양평군 양서면 양수리": "4183031021"}
    assert parcel_number("경기도 양평군 양서면 양수리 산 12-3", codes) == "4183031021200120003"
    road = PATTERN["road"].match("경기도 파주시 탄현면 헤이리마을길 82, 1층")
    assert road.groups()[2:5] == ("탄현면", "헤이리마을길", "82")


def test_names():
    assert normalize_name("(주)강변 커피 양평점") == "강변커피"
    assert core_name("강변 커피 양평점") == "강변커피"
    assert similarity("강변커피", "강변커피양평") == 0.9


def test_spot_model_recovers_preference():
    rng = np.random.default_rng(0)
    model = object.__new__(SpotModel)
    n, k = 400, 30
    model.penalty, model.size = 2.0, np.full(n, k)
    model.X = rng.normal(size=(n * k, 4))
    utility = model.X @ [-1.5, 0, 0, 0.5] + rng.gumbel(size=n * k)
    best = utility.reshape(n, k).argmax(1) + np.arange(n) * k
    model.chosen = np.isin(np.arange(n * k), best)
    model.events = pd.DataFrame({"year": np.full(n, 2020)})
    assert model.fit().coef == pytest.approx([-1.5, 0, 0, 0.5], abs=0.2)
