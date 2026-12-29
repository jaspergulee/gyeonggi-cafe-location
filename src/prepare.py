"""From raw data to a table of shops

uv run python src/prepare.py
"""

import pandas as pd

import classify
import geo
import licenses
import shops
import stores
from config import DATA, OUT


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    L, seoul = licenses.build("gyeonggi"), licenses.build("seoul")
    L.to_parquet(OUT / "licenses.parquet", index=False)

    gold = pd.read_csv(DATA / "labels" / "gold.csv")
    review = pd.read_csv(DATA / "labels" / "review.csv")
    weak = [
        shops.weak_labels(d[classify.ambiguous(d) & ~d["closed"]], shops.load(sido))
        for d, sido in ((seoul, "서울"), (L, "경기"))
    ]
    model = classify.train(seoul, L, gold, pd.concat(weak, ignore_index=True))
    labels = classify.apply_review(classify.classify(L, model, gold), L, review)

    S = stores.build(L, labels)
    S.to_parquet(OUT / "stores.parquet", index=False)
    print(f"{len(L):,} licenses, {S['is_cafe'].sum():,} cafes")

    if not (geo.OSM / "roads.parquet").exists():
        geo.clip_osm()
    geo.build_rasters()
    geo.build_graph()


if __name__ == "__main__":
    main()
