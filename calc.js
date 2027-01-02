// Universe membership, Z-scores and ranks. Same formulas as src/metrics.py.
(function (root) {
  const WINDOWS = ["1M", "3M", "6M", "9M", "12M"];
  const SIZES = ["LargeCap", "LargeCap", "MidCap", "SmallCap", "MicroCap"];
  // Base codes: 0 Nifty 50, 1 Next 50, 2 Midcap 150, 3 Smallcap 250, 4 Microcap 250
  const UNIVERSES = {
    total750: ["Nifty Total Market 750", "TotalMarket750", [0, 1, 2, 3, 4]],
    nifty500: ["Nifty 500", "Nifty500", [0, 1, 2, 3]],
    nifty50: ["Nifty 50", "Nifty50", [0]],
    nifty_next50: ["Nifty Next 50", "NiftyNext50", [1]],
    nifty100: ["Nifty 100", "Nifty100", [0, 1]],
    midcap150: ["Nifty Midcap 150", "Midcap150", [2]],
    midsmallcap400: ["Nifty Midsmallcap 400", "Midsmallcap400", [2, 3]],
    smallcap250: ["Nifty Smallcap 250", "Smallcap250", [3]],
    microcap250: ["Nifty Microcap 250", "Microcap250", [4]],
  };

  function rankBy(rows, key, out) {
    const have = rows.filter(r => r[key] != null).sort((a, b) => b[key] - a[key]);
    let rank = 0;
    have.forEach((r, i) => {
      if (i === 0 || r[key] !== have[i - 1][key]) rank = i + 1;
      r[out] = rank;
    });
    for (const r of rows) if (r[key] == null) r[out] = null;
  }

  function build(day, stocks, universe, weights) {
    const bases = new Set(UNIVERSES[universe][2]);
    const at = day.cols.indexOf("base"), stale = new Set(day.stale);
    const rows = day.rows.filter(r => bases.has(r[at])).map(r => {
      const o = {};
      day.cols.forEach((c, i) => { o[c] = r[i]; });
      const s = stocks[o.sym] || ["", ""];
      o.name = s[0]; o.ind = s[1]; o.size = SIZES[o.base]; o.stale = stale.has(o.sym);
      return o;
    });
    for (const w of WINDOWS) {
      const v = rows.map(r => r["sh" + w]).filter(x => x != null);
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1));
      for (const r of rows) r["z" + w] = r["sh" + w] == null || !sd ? null : (r["sh" + w] - mean) / sd;
    }
    for (const r of rows) {
      r.z = null;
      if (["3M", "6M", "9M", "12M"].every(w => r["z" + w] != null)) {
        let sum = 0, tot = 0;
        for (const w of WINDOWS) if (r["z" + w] != null) { sum += weights[w] * r["z" + w]; tot += weights[w]; }
        r.z = sum / tot;
      }
    }
    rankBy(rows, "z", "zr");
    rankBy(rows, "sh12M", "sr");
    rankBy(rows, "sor", "sor_r");
    for (const w of ["1M", "3M", "6M", "12M"]) rankBy(rows, "p" + w, "r" + w);
    return rows;
  }

  // Rank order, unranked stocks last.
  const ordered = (rows, key) =>
    [...rows].sort((a, b) => (a[key] ?? 1e9) - (b[key] ?? 1e9) || (a.sym < b.sym ? -1 : 1));

  root.Calc = { WINDOWS, UNIVERSES, SIZES, build, ordered };
  if (typeof module !== "undefined") module.exports = root.Calc;
})(typeof window === "undefined" ? globalThis : window);
