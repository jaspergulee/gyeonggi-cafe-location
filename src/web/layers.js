/* Sources and layers of the maps */
const EXTENT = [126.3, 36.85, 127.95, 38.35],
  COLORS = ["#cf2612", "#f0602a", "#f8953a", "#f6bf57"],
  TONE = {
    land: "#eef0d8",
    farm: "#e8e9c2",
    grass: "#cfe3a6",
    wood: "#9cc583",
    town: "#efe5d4",
    water: "#86c5e6",
    veil: "#f4f3ea",
    ink: "#33291f",
    halo: "#fffdf4",
    ring: "#24423a",
  };

const point = (lon, lat, properties = {}) => ({
    type: "Feature",
    properties,
    geometry: { type: "Point", coordinates: [lon, lat] },
  }),
  line = (coordinates, properties = {}) => ({
    type: "Feature",
    properties,
    geometry: { type: "LineString", coordinates },
  }),
  area = coordinates => ({
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates },
  }),
  collect = features => ({ type: "FeatureCollection", features }),
  frame = (w, s, e, n) => [
    [w, n],
    [e, n],
    [e, s],
    [w, s],
  ];

/** South of the ceasefire line, where place names are shown */
const SOUTH = [
  [125, 37.6],
  [126.2, 37.76],
  [126.55, 37.81],
  [126.665, 37.85],
  [126.675, 37.95],
  [126.8, 38],
  [126.95, 38.13],
  [127.1, 38.29],
  [127.5, 38.33],
  [128, 38.32],
  [128.3, 38.42],
  [128.36, 38.62],
  [129, 38.62],
  [129, 36],
  [125, 36],
  [125, 37.6],
];

const get = name => ["get", name],
  kind = (...names) => ["in", get("class"), ["literal", names]],
  zoom = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops],
  grow = (...stops) => ["interpolate", ["exponential", 1.6], ["zoom"], ...stops],
  road = (motorway, trunk, primary, other) => [
    "match",
    get("class"),
    ...["motorway", motorway, "trunk", trunk, "primary", primary],
    other,
  ],
  whenOpen = (open, shut) => ["match", get("open"), 1, open, shut],
  onLeft = (left, right) => ["match", get("side"), "left", left, right];

const TERRAIN = { source: "ground", exaggeration: 1.4 };
const layer = (id, type, source, { from, filter, min, max, layout = {}, paint = {} }) => ({
  id,
  type,
  source,
  ...(from && { "source-layer": from }),
  ...(filter && { filter }),
  ...(min && { minzoom: min }),
  ...(max && { maxzoom: max }),
  layout,
  paint,
});
const fill = (id, from, filter, color) =>
  layer(id, "fill", "land", { from, filter, paint: { "fill-color": color } });
const text = (id, source, field, size, { layout, paint, ...rest } = {}) =>
  layer(id, "symbol", source, {
    ...rest,
    layout: { "text-field": field, "text-font": ["Map Bold"], "text-size": size, ...layout },
    paint: {
      "text-color": TONE.ink,
      "text-halo-color": TONE.halo,
      "text-halo-width": 1.7,
      ...paint,
    },
  });

const sources = () => ({
  land: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  shade: elevation(),
  score: { type: "raster", tiles: scoreUrl(), tileSize: TILE, minzoom: 7, maxzoom: 17 },
  cafes: { type: "geojson", data: CAFE_POINTS },
  borders: {
    type: "geojson",
    data: collect([
      ...ART.borders.inner.map(c => line(c, { outer: 0 })),
      ...ART.borders.outer.map(c => line(c, { outer: 1 })),
    ]),
  },
});
const elevation = () => ({
  type: "raster-dem",
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 12,
});

const land = () => [
  { id: "back", type: "background", paint: { "background-color": TONE.land } },
  fill("farm", "landcover", kind("farmland"), TONE.farm),
  fill("grass", "landcover", kind("grass"), TONE.grass),
  fill("wood", "landcover", kind("wood"), TONE.wood),
  fill("town", "landuse", kind("residential", "commercial", "industrial", "retail"), TONE.town),
  layer("hills", "hillshade", "shade", {
    paint: {
      "hillshade-exaggeration": 0.4,
      "hillshade-shadow-color": "#456a47",
      "hillshade-highlight-color": "#fffbe2",
      "hillshade-accent-color": "#6f8f5c",
    },
  }),
];

const water = () => [
  fill("water", "water", null, TONE.water),
  layer("stream", "line", "land", {
    from: "waterway",
    min: 11,
    paint: { "line-color": TONE.water, "line-width": zoom(11, 0.6, 15, 3) },
  }),
];

const ways = () => {
  const way = (id, color, far, near) =>
      layer(id, "line", "land", {
        from: "transportation",
        min: 9.5,
        filter: kind("motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"),
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": color,
          "line-width": grow(10, road(...far), 15, road(...near)),
          "line-opacity": zoom(9.5, 0, 10.5, 1),
        },
      }),
    border = (id, outer, color, width, opacity) =>
      layer(id, "line", "borders", {
        max: 12,
        filter: ["==", get("outer"), outer],
        paint: { "line-color": color, "line-width": width, "line-opacity": opacity },
      });
  return [
    way("edge", "#c9bfa6", [2.6, 2.1, 1.7, 0], [15, 13, 11, 6]),
    way("road", "#ffffff", [1.7, 1.3, 1, 0], [12, 10, 8.5, 4.2]),
    layer("rail", "line", "land", {
      from: "transportation",
      min: 10,
      filter: kind("rail"),
      paint: { "line-color": "#8a8f94", "line-width": 1.3, "line-dasharray": [4, 2] },
    }),
    border("inner", 0, "#5e7f5a", 0.8, 0.5),
    border("outer", 1, "#4c6d4b", 1.4, 0.75),
  ];
};

const score = () =>
  layer("score", "raster", "score", {
    paint: { "raster-fade-duration": 0, "raster-opacity": 0.95 },
  });

const cafes = () => [
  layer("cafe", "circle", "cafes", {
    max: 13,
    layout: { "circle-sort-key": get("open") },
    paint: {
      "circle-radius": zoom(7, 0.9, 8, 1.5, 10, 2.8, 12, 4.4, 13, 5.5),
      "circle-color": whenOpen("#3d1f10", "#ffffff"),
      "circle-opacity": zoom(8.6, get("open"), 10, 1),
      "circle-stroke-color": whenOpen("#ffffff", "#8c7564"),
      "circle-stroke-width": zoom(8.6, 0, 10, 0.9, 12, 1.4),
      "circle-stroke-opacity": zoom(8.6, 0, 10, 1),
    },
  }),
  layer("cafe-cup", "symbol", "cafes", {
    min: 13,
    layout: {
      "icon-image": whenOpen("cup-full", "cup-empty"),
      "icon-size": zoom(13, 0.75, 16, 1.15),
      "icon-allow-overlap": true,
    },
  }),
];

const NAMED = ["river", "lake", "street", "hamlet", "village", "township", "city"];
/** Places without an English name stay unlabeled on the English map */
const placeName = () =>
  korean()
    ? ["coalesce", get("name:ko"), get("name")]
    : ["coalesce", get("name:en"), get("name:latin"), ""];
const names = townshipFrom => {
  const field = placeName(),
    along = { "symbol-placement": "line", "symbol-spacing": 420, "text-max-angle": 30 },
    light = { "text-font": ["Map Medium"] },
    blue = { "text-color": "#2c6c92", "text-halo-color": "#d5eefa" },
    south = ["within", { type: "Polygon", coordinates: [SOUTH] }];
  const place = (id, min, size, classes, layout) =>
    text(id, "land", field, size, {
      from: "place",
      min,
      filter: ["all", kind(...classes), south],
      layout: { "text-padding": 6, ...layout },
    });
  return [
    text("river", "land", field, 13, {
      from: "waterway",
      min: 10,
      filter: kind("river"),
      layout: along,
      paint: blue,
    }),
    text("lake", "land", field, 12.5, { from: "water_name", min: 10.5, paint: blue }),
    text("street", "land", field, 11, {
      from: "transportation_name",
      min: 11.5,
      filter: kind("motorway", "trunk", "primary"),
      layout: { ...along, ...light },
      paint: { "text-color": "#6d6456" },
    }),
    place("hamlet", 13.2, 11.5, ["hamlet", "isolated_dwelling", "neighbourhood"], light),
    place("village", 12.4, zoom(11, 11.5, 14, 14), ["village", "suburb", "quarter"]),
    place("township", townshipFrom, zoom(9, 12, 14, 18), ["town"]),
    place("city", townshipFrom, zoom(9, 15, 13, 22), ["city"]),
  ];
};

/** Map in the cup: pale outside Gyeonggi, and a ready-made relief picture at the first zoom */
function cupStyle() {
  const veil = (id, opacity) =>
      layer(id, "fill", "outside", { paint: { "fill-color": TONE.veil, "fill-opacity": opacity } }),
    around = frame(124, 35, 130, 40),
    cities = ART.borders.city.map(([name, lon, lat]) =>
      point(lon, lat, { "name:ko": name, "name:en": spelled(name.slice(0, -1)) }),
    );
  return {
    version: 8,
    sources: {
      ...sources(),
      relief: { type: "image", url: ART.relief, coordinates: frame(...EXTENT) },
      cities: { type: "geojson", data: collect(cities) },
      outside: { type: "geojson", data: area([[...around, around[0]], ...ART.borders.outer]) },
    },
    layers: [
      ...land(),
      veil("veil", 0.5),
      ...water(),
      veil("veil-water", 0.18),
      layer("relief", "raster", "relief", {
        paint: { "raster-opacity": zoom(9.6, 1, 10.8, 0), "raster-fade-duration": 0 },
      }),
      ...ways(),
      score(),
      ...cafes(),
      ...names(10.2).filter(q => q.id !== "city"),
      text("city", "cities", placeName(), 13, { layout: { "text-padding": 2 } }),
    ],
  };
}

/** 3D map of the surroundings: terrain, buildings, landmarks */
function sceneStyle() {
  return {
    version: 8,
    sources: {
      ...sources(),
      ground: elevation(),
      rings: { type: "geojson", data: collect([]) },
      marks: { type: "geojson", data: collect([]) },
    },
    terrain: TERRAIN,
    sky: {
      "sky-color": "#a9d6ee",
      "horizon-color": "#f6f2e4",
      "fog-color": "#eef3ea",
      "sky-horizon-blend": 0.7,
      "horizon-fog-blend": 0.8,
      "fog-ground-blend": 0.82,
    },
    layers: [
      ...land(),
      ...water(),
      layer("footprint", "fill", "land", {
        from: "building",
        min: 13.2,
        layout: { visibility: "none" },
        paint: { "fill-color": "#f6ead6", "fill-outline-color": "#c9b594" },
      }),
      ...ways(),
      score(),
      layer("ring", "line", "rings", {
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": TONE.ring,
          "line-width": 1.4,
          "line-opacity": 0.55,
          "line-dasharray": [3, 3],
        },
      }),
      layer("building", "fill-extrusion", "land", {
        from: "building",
        min: 13.2,
        paint: {
          "fill-extrusion-color": "#fbf3e4",
          "fill-extrusion-height": ["*", 1.5, ["coalesce", get("render_height"), 4]],
          "fill-extrusion-base": ["coalesce", get("render_min_height"), 0],
          "fill-extrusion-opacity": 0.95,
        },
      }),
      ...cafes(),
      ...names(9),
      text("mark", "marks", get("text"), 13, {
        filter: ["all", ["has", "icon"], ["!=", get("side"), "hidden"]],
        layout: {
          "icon-image": get("icon"),
          "icon-anchor": "bottom",
          "icon-allow-overlap": true,
          "icon-padding": 0,
          "text-anchor": onLeft("right", "left"),
          "text-justify": onLeft("right", "left"),
          "text-offset": onLeft(["literal", [-1.25, -3.35]], ["literal", [1.25, -3.35]]),
          "text-line-height": 1.15,
          "text-padding": 3,
          "symbol-sort-key": get("order"),
        },
        paint: { "text-color": get("color"), "text-halo-color": "#ffffff", "text-halo-width": 2 },
      }),
      text("ring-name", "rings", get("name"), 12, {
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "text-color": TONE.ring },
      }),
      // invisible text where the flags stand, so that other labels keep clear
      text("flag", "marks", get("text"), 15, {
        filter: ["!", ["has", "icon"]],
        layout: { "text-anchor": "bottom", "text-offset": [0, -4.5], "text-padding": 9 },
        paint: { "text-opacity": 0 },
      }),
    ],
  };
}
