for (const k of ["parcel", "road"]) {
  const q = DATA.places[k],
    v = unpack(q),
    A = [b64(q.n, Uint16Array), b64(q.sub, Uint16Array), v.x, v.y];
  let i = 0;
  q.list = q.names.map(([si, em, key, c]) =>
    [si, em, key, ...A.map(a => Array.from(a.subarray(i, i + c))), (i += c)].slice(0, 7),
  );
}
const LOTS = new Map();
DATA.places.parcel.list.forEach(p => {
  const k = p[0] + " " + p[1];
  if (!LOTS.has(k)) LOTS.set(k, []);
  LOTS.get(k).push(p);
});
const whereIs = (x, y, adm) => {
  let b = Infinity,
    ri = "";
  (LOTS.get(adm) || []).forEach(p =>
    p[5].forEach((v, i) => {
      const d = (v - x) ** 2 + (p[6][i] - y) ** 2;
      if (d < b) {
        b = d;
        ri = p[2];
      }
    }),
  );
  return ri ? `${adm} ${ri}` : adm;
};
const median = a => {
  const s = [...a].sort((p, q) => p - q),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const spread = (rows, gap, both) => {
  const r = rows.find(a => gap <= a[0]);
  return (both ? r[1] : r[2]) ?? r[1] ?? r[2];
};
const at = (x, y, o) => {
  const [lat, lon] = TM.inv(x, y);
  return {
    lat,
    lon,
    ...o,
  };
};

function byNumber(e, n, sub, kind) {
  const acc = DATA.places[kind].acc,
    [N0, S0, X0, Y0] = e.slice(3),
    k = N0.findIndex((v, i) => v === n && S0[i] === sub);
  if (k >= 0)
    return {
      x: X0[k],
      y: Y0[k],
      err: 0,
    };
  const ns = [...new Set(N0)],
    mid = A => ns.map(v => median(A.filter((_, i) => N0[i] === v))),
    xs = mid(X0),
    ys = mid(Y0);
  let j = 0;
  ns.forEach((v, i) => {
    if (Math.abs(v - n) < Math.abs(ns[j] - n)) j = i;
  });
  const gap = Math.abs(ns[j] - n);
  if (!gap)
    return {
      x: xs[j],
      y: ys[j],
      err: acc[0][1],
    };
  if (kind === "road") {
    const b = ns.findIndex(v => v > n),
      a = b - 1;
    if (b > 0) {
      const w = (n - ns[a]) / (ns[b] - ns[a]);
      return {
        x: xs[a] * (1 - w) + xs[b] * w,
        y: ys[a] * (1 - w) + ys[b] * w,
        err: spread(acc, gap, true),
      };
    }
  }
  return {
    x: xs[j],
    y: ys[j],
    err: spread(acc, gap, false),
  };
}

function locate(q) {
  const num = (q.match(/\d{2,3}\.\d+/g) || []).map(Number);
  if (num.length === 2) {
    const lat = num.find(v => v > 33 && v < 39),
      lon = num.find(v => v > 124 && v < 132);
    return lat && lon
      ? {
          lat,
          lon,
        }
      : {
          error: () => word("outside_korea"),
        };
  }
  const s = q
    .replace(/\(.*?\)/g, "")
    .replace(/경기도|^경기\s/g, "")
    .replace(/[\s,]/g, "")
    .replace(/지하(?=\d)/g, "");
  const hits = (list, key) =>
    list
      .map(e => ({
        e,
        k: s.indexOf(e[key]),
      }))
      .filter(({ e, k }) => k >= 0 && (k === 0 || /[읍면시군구동리도]$/.test(s.slice(0, k))))
      .map(({ e, k }) => ({
        e,
        rest: s.slice(k + e[key].length),
      }));
  const longest = (h, key) => {
    const L = Math.max(...h.map(a => a.e[key].length));
    return h.filter(a => a.e[key].length === L);
  };
  const narrow = (h, em) => {
    const a = h.filter(({ e }) => s.includes(e[0].split(" ")[0])),
      b = (a.length ? a : h).filter(({ e }) => [].concat(e[em]).some(v => s.includes(v)));
    return b.length ? b : a.length ? a : h;
  };
  const answer = (kind, h, label) => {
    if (h.length > 1)
      return {
        error: () =>
          word("ambiguous", {
            names: h
              .slice(0, 6)
              .map(a => addressName(label(a.e)))
              .join(korean() ? ", " : "; "),
          }),
      };
    const { e, rest } = h[0],
      [, a, b] = rest.match(/^(\d+)(?:-(\d+))?/),
      n = +a,
      sub = +(b || 0),
      way = (rest.match(/^\d+번?길(\d+)/) || [])[1],
      p = byNumber(e, n, sub, kind),
      err = Math.round(p.err + (way ? way * 10 : 0)),
      name = label(e) + " " + n + (way ? "번길 " + way : sub ? "-" + sub : "");
    return err > 500
      ? {
          far: at(p.x, p.y, {}),
          error: () => word("unlocated", { name: addressName(name) }),
        }
      : at(p.x, p.y, {
          name,
          err,
        });
  };
  let h = hits(DATA.places.road.list, 2).filter(a => /^\d/.test(a.rest));
  if (h.length) return answer("road", narrow(longest(h, 2), 1), e => `${e[0]} ${e[2]}`);
  h = hits(DATA.places.parcel.list, 2);
  if (h.length) {
    h = narrow(longest(h, 2), 1);
    const { e } = h[0],
      far = at(e[5][0], e[6][0], {}),
      m = h.filter(a => /^\d/.test(a.rest));
    return m.length
      ? answer("parcel", m, e => `${e[0]} ${e[1]} ${e[2]}`)
      : {
          far,
          error: () =>
            h.some(a => /^산\d/.test(a.rest))
              ? word("mountain", { q })
              : word("need_lot", { name: addressName(`${e[1]} ${e[2]}`) }),
        };
  }
  const em = DATA.places.parcel.list.find(e => s.includes(e[1]));
  return {
    far: em && at(em[5][0], em[6][0], {}),
    error: () =>
      em ? word("need_number", { name: addressName(em[1]) }) : word("not_found", { q }),
  };
}
