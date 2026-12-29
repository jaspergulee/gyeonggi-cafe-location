# Gyeonggi Large Cafe Location Analysis

English · [한국어](README.ko.md)

Evaluation of large cafe opening potential at 510,000 rural roadside points in Gyeonggi, the province around Seoul

### [Dashboard](https://jaspergulee.github.io/gyeonggi-cafe-location/) · [Analysis Notebook (in Korean)](analysis.ipynb)

[![Dashboard: address search, 3D map and charts](docs/demo.en.webp)](https://jaspergulee.github.io/gyeonggi-cafe-location/)

![Map of the surroundings](docs/site.en.webp)

## Key Results

| Item | Result | Baseline |
|---|---|---|
| Mean Percentile of Actual Openings (2021 to 2026, 380 Cafes) | 86.2 (90% interval 83.6 to 88.5) | Random: 50 |
| Share of Openings in the Top 10% of Roadside Scores | 58% | Random: 10% |
| Openings Within 200 m of a Former Restaurant Site | 89% | All roadside: 37% |

- Distance to a former restaurant site alone: 84.9
- Model comparison: 86.2 for the four-factor model, 76.8 for the 21-variable grid model
- Opening ratio at top 20% water views: 1.3 times for large cafes, 0.8 times for small cafes
- Five-year survival rate: 67% for the top 5% of sites, 75 to 77% for the others. Need for a distinction between opening potential and business performance

## Dashboard Features

- Location score lookup by address, coordinates or map click
- 3D and flat maps of the surroundings: place names and distances to mountains, lakes, stations, motorway exits and sights
- Close-up of roadside scores and large cafe locations
- Comparison of up to 20 places, with instant recalculation after a pin move
- Rank by factor and large cafes within 3 km
- Zoom and pan on the small map, selected places marked in the charts
- i button next to each chart title: explanation for first-time readers
- English and Korean versions, with address search in Korean only

## Analysis Method

| Step | Description |
|---|---|
| Target | Independent cafes of 200 m² or more in rural towns (eup, myeon), more than 300 m from apartments |
| Cafe Identification | License category, name rules, an n-gram model of names, labels cross-checked by LLMs |
| Candidate Sites | A point every 60 m along the roads |
| Factors | Distance to a former restaurant site, a former cafe site and a main road, and the rank of the water view |
| Model | Conditional logit: choice of the actual site among candidates within 1 km |
| Validation | Training on prior years, prediction of each year's openings, bootstrap by city |

## Data

| Data | Source | Folder |
|---|---|---|
| Licenses of Restaurants, Snack Bars and Bakeries (Gyeonggi, Seoul) | [Ministry of the Interior and Safety](https://www.data.go.kr) | `data/licenses/{gyeonggi,seoul}/` |
| Shop Registry (Gyeonggi, Seoul) | [Small Enterprise and Market Service](https://www.data.go.kr/data/15083033/fileData.do) | `data/shops/` |
| Building Register, District Codes | Ministry of Land, Infrastructure and Transport, Ministry of the Interior and Safety | `data/building/`, `data/codes/` |
| District Borders | [admdongkor](https://github.com/vuski/admdongkor) | `data/geo/` |
| Roads, Buildings, Land Use | [OpenStreetMap, Geofabrik](https://download.geofabrik.de/asia/south-korea/index.html) | `data/osm/` |
| Elevation | [Copernicus DEM 30m](https://registry.opendata.aws/copernicus-dem/) | `data/dem/` |
| Visitors to Major Sights | [Ministry of Culture, Sports and Tourism](https://know.tour.go.kr) | `data/tourism/` |

Maps on the page: [OpenFreeMap](https://openfreemap.org), [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/)

Raw data and the cafe identification labels with shop names (`data/labels/`): excluded from the repository

## Files

```
index.html            dashboard
analysis.ipynb        analysis notebook (in Korean)
src/
  licenses.py         cleans the licenses
  shops.py            matches the shop registry
  classify.py         finds the cafes
  stores.py           merges licenses into shops
  geo.py              terrain, roads, land use
  openings.py         openings
  spot_model.py       location model
  grid_model.py       grid model, for comparison
  survival.py         survival
  evaluate.py         test year by year
  backdrop.py         relief picture and city borders
  landmarks.py        sights, lakes, mountains, stations, motorway exits
  fonts.py            font subsets
  dashboard.py        builds the dashboard
  web/                structure, style and behavior of the page
    words.js          words on the page, in Korean and English
    notes.en.md       texts behind the i buttons (Korean: notes.ko.md)
    roman.js          Korean place names in Latin letters
  vendor/             MapLibre GL JS and its license
tests/
```

## Run

```bash
uv sync
uv run python src/prepare.py       # clean the data
uv run python src/spot_model.py    # roadside points and views
uv run python src/evaluate.py      # test the model

uv run --group web python src/backdrop.py     # relief picture
uv run --group web python src/landmarks.py    # landmarks
uv run --group web python src/fonts.py        # fonts
uv run python src/dashboard.py                # dashboard
uv run --group web python tests/check_dashboard.py  # page against Python results
```

Tasks possible without the raw data

```bash
uv run python src/dashboard.py --page         # apply changes to text, color or layout
uv run --group web python tests/check_screen.py     # check the page
uv run pytest
```

## AI

Claude Opus 5.6 (Anthropic): code and documentation

## Fonts and Libraries

Jua, Wanted Sans (SIL OFL 1.1) · MapLibre GL JS (BSD 3-Clause) · Lucide (ISC)

## License

The code is under the [MIT license](LICENSE). Data, maps, fonts and libraries follow the terms of their providers.
