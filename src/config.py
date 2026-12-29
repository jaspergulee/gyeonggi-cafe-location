import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("CAFE_DATA", ROOT / "data"))
OUT = DATA / "processed"

CRS = "EPSG:5186"
WALK = 300.0  # walking distance of apartments (m)
NEAR = 1000.0  # neighborhood (m)
MIN_AREA = 200.0  # smallest large cafe (m²)
START = 2005
