(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { UNIVERSES, WINDOWS, SIZES } = Calc;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("mr-" + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("mr-" + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dash = '<span class="mut">–</span>';
  const pct = (v, d = 1) => v == null ? dash : `<span class="${v < 0 ? "neg" : "pos"}">${v > 0 ? "+" : ""}${(v * 100).toFixed(d)}%</span>`;
  const num = (v, d = 2) => v == null ? dash : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
  const day = (s, o = { day: "numeric", month: "short", year: "numeric" }) => new Date(s + "T00:00:00").toLocaleDateString("en-GB", o);
  const pill = r => `<span class="pill b${r.base}">${r.size.replace("Cap", "")}</span>`;
  const move = r => r.d == null ? dash : r.d === "new" ? '<span class="pos">New</span>' : r.d === 0 ? '<span class="mut">0</span>'
    : `<span class="${r.d > 0 ? "pos" : "neg"}">${r.d > 0 ? "▲" : "▼"}${Math.abs(r.d)}</span>`;

  // key, header, renderer, default sort direction, shown only with "all columns"
  const p = (k, h, x) => [k, h, r => pct(r[k]), -1, x];
  const n = (k, h, x, d = 2) => [k, h, r => num(r[k], d), -1, x];
  const cmp = r => num(r.cmp) + (r.stale ? "*" : ""), CMP = ["cmp", "CMP", cmp, -1];
  const COLS = {
    dash: [
      ["zr", "Rank", r => r.zr ?? dash, 1], ["d", "Change", move, -1], ["name", "Stock", null, 1], ["base", "Size", pill, 1],
      n("z", "Z-score"), CMP, p("dma", "vs 200 DMA"), p("ath", "from ATH"),
      p("p1M", "1M"), p("p3M", "3M"), p("p6M", "6M"), p("p9M", "9M", 1), p("p12M", "12M"), p("p24M", "24M", 1),
      ...WINDOWS.flatMap(w => [n("sh" + w, w + " Sharpe", 1), n("z" + w, w + " Z", 1)]),
      n("mto", "Median T/O Cr", 0, 1), n("bto", "Low 10% T/O Cr", 1, 1), n("mc", "Mkt cap Cr", 1, 0), ["ind", "Industry", r => esc(r.ind), 1],
    ],
    mom: [
      ["sr", "Rank", r => r.sr ?? dash, 1], ["d", "Change", move, -1], ["name", "Stock", null, 1], ["base", "Size", pill, 1],
      n("sh12M", "12M Sharpe"), n("sor", "Sortino"), n("gpr", "GPR"), n("ud", "Up/down days"), CMP,
      p("p1M", "1M"), p("p3M", "3M"), p("p6M", "6M"), p("p9M", "9M", 1), p("p12M", "12M"), p("p24M", "24M", 1),
      ["sd12M", "Daily std dev", r => r.sd12M == null ? dash : (r.sd12M * 100).toFixed(2) + "%", 1, 1],
      n("mto", "Median T/O Cr", 0, 1), n("mc", "Mkt cap Cr", 1, 0), ["ind", "Industry", r => esc(r.ind), 1],
    ],
  };
  const RANK = { dash: "zr", mom: "sr" };
  const PAGE = 100;

  const S = {
    view: store.get("view", "dash"), universe: store.get("universe", "total750"), compare: store.get("compare", 1),
    date: null, sizes: new Set(), sort: null, dir: 1, shown: PAGE, stars: new Set(store.get("stars", [])), all: store.get("all", false),
  };
  let index, stocks, rows = [], before = [], cmpDate = null, history = null, seq = 0;
  const cache = new Map();
  const listView = () => S.view === "mom" ? "mom" : "dash";

  const json = Gate.json;
  const session = d => {
    if (!cache.has(d)) cache.set(d, json(`d/${d}.json`).catch(e => { cache.delete(d); throw e; }));
    return cache.get(d);
  };
  function status(msg, err) { $("status").textContent = msg || ""; $("status").classList.toggle("err", !!err); }

  // ---------- data ----------
  async function load() {
    const me = ++seq, i = index.dates.indexOf(S.date), j = i - S.compare;
    cmpDate = j >= 0 ? index.dates[j] : null;
    status("Loading…");
    try {
      const [a, b] = await Promise.all([session(S.date), cmpDate ? session(cmpDate) : null]);
      if (me !== seq) return;                    // a newer selection won
      rows = Calc.build(a, stocks, S.universe, index.weights);
      before = b ? Calc.build(b, stocks, S.universe, index.weights) : [];
      status("");
    } catch {
      if (me === seq) status("Could not load this date. Check your connection and try again.", true);
      return;
    }
    const inds = [...new Set(rows.map(r => r.ind).filter(Boolean))].sort(), was = $("industry").value;
    $("industry").innerHTML = '<option value="">All</option>' + inds.map(x => `<option>${esc(x)}</option>`).join("");
    if (inds.includes(was)) $("industry").value = was;
    S.shown = PAGE;
    render();
  }
  function changes(key) {
    const old = new Map(before.map(r => [r.sym, r[key]]));
    for (const r of rows) r.d = !cmpDate || r[key] == null ? null : old.get(r.sym) == null ? "new" : old.get(r.sym) - r[key];
  }

  // ---------- render ----------
  function filtered() {
    const q = $("q").value.trim().toLowerCase(), key = RANK[listView()];
    const v = id => $(id).value === "" ? null : +$(id).value;
    const top = v("top"), mto = v("mto"), ath = v("ath"), p12 = v("p12"), ind = $("industry").value;
    return rows.filter(r =>
      (!q || r.name.toLowerCase().includes(q) || r.sym.toLowerCase().includes(q)) &&
      (!S.sizes.size || S.sizes.has(r.size)) && (!ind || r.ind === ind) &&
      (top == null || (r[key] != null && r[key] <= top)) && (mto == null || (r.mto ?? -1) >= mto) &&
      (ath == null || r.ath >= -ath / 100) && (p12 == null || (r.p12M != null && r.p12M > p12 / 100)) &&
      (!$("dma").checked || (r.dma != null && r.dma > 0)) && (!$("star").checked || S.stars.has(r.sym)));
  }
  function sorted(list) {
    const k = S.sort || RANK[listView()], dir = S.sort ? S.dir : 1;
    const val = r => k === "d" && r.d === "new" ? 1e6 : r[k];
    return Calc.ordered(list, RANK[listView()]).sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
  }
  const star = r => `<button class="starb" type="button" data-star="${esc(r.sym)}" aria-pressed="${S.stars.has(r.sym)}" aria-label="Watchlist: ${esc(r.name)}">${S.stars.has(r.sym) ? "★" : "☆"}</button>`;

  function render() {
    index.dates.at(-1) === S.date ? $("latest").disabled = true : $("latest").disabled = false;
    const i = index.dates.indexOf(S.date);
    $("prev").disabled = i <= 0; $("next").disabled = i >= index.dates.length - 1;
    $("date").value = S.date;
    $("asof").textContent = `Closing prices of ${day(S.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}`;
    history_replace();
    for (const b of $("tabs").children) b.dataset.view === S.view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
    $("list").hidden = !COLS[S.view]; $("moves").hidden = S.view !== "moves"; $("about").hidden = S.view !== "about";
    if (S.view === "moves") return renderMoves();
    if (S.view === "about") return renderAbout();
    changes(RANK[S.view]);
    renderList();
  }
  function history_replace() {
    const h = new URLSearchParams({ date: S.date === index.dates.at(-1) ? "latest" : S.date, universe: S.universe, view: S.view });
    window.history.replaceState(null, "", "#" + h);
  }

  function renderList() {
    const cols = COLS[S.view].filter(c => S.all || !c[4]), key = RANK[S.view];
    const list = sorted(filtered()), page = list.slice(0, S.shown), active = S.sort || key;
    const nf = ["industry", "top", "mto", "ath", "p12"].filter(x => $(x).value !== "").length + $("dma").checked + $("star").checked + (S.sizes.size > 0);
    $("filterBtn").textContent = nf ? `Filters (${nf})` : "Filters";
    const un = rows.filter(r => r[key] == null).length, late = rows.filter(r => r.stale).length;
    $("count").textContent = `${list.length === rows.length ? "" : list.length + " of "}${rows.length} stocks` +
      (un ? `, ${un} unranked (under 12 months of prices)` : "") + (cmpDate ? `. Change is since ${day(cmpDate)}.` : ".") + (late ? ` ${late} marked * had no closing price yet and use the previous close.` : "");
    $("sort").innerHTML = COLS[S.view].filter(c => !c[4]).map(c => `<option value="${c[0]}"${c[0] === active ? " selected" : ""}>Sort: ${c[1]}</option>`).join("");
    if (!list.length) {
      $("tbl").innerHTML = $("cards").innerHTML = `<p class="empty">${$("star").checked && !S.stars.size ? "Your watchlist is empty. Tap ☆ on a stock to add it." : "No stocks match these filters."}</p>`;
      $("more").hidden = true; return;
    }
    const cls = c => c[0] === "name" ? "l stk" : c[0] === "ind" || c[0] === "base" ? "l" : "";
    $("tbl").innerHTML = "<table><thead><tr><th></th>" + cols.map(c =>
      `<th class="${cls(c)}"${c[0] === active ? ` aria-sort="${(S.sort ? S.dir : 1) > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${c[0]}">${c[1]}${c[0] === active ? ((S.sort ? S.dir : 1) > 0 ? " ▴" : " ▾") : ""}</button></th>`).join("") +
      "</tr></thead><tbody>" + page.map(r => `<tr data-sym="${esc(r.sym)}"><td>${star(r)}</td>` + cols.map(c =>
        c[0] === "name" ? `<td class="l stk"><b>${esc(r.name)}</b><span>${esc(r.sym)}</span></td>` : `<td class="${cls(c)}">${c[2](r)}</td>`).join("") + "</tr>").join("") + "</tbody></table>";
    const score = S.view === "dash" ? ["Z-score", r => num(r.z)] : ["Sharpe", r => num(r.sh12M)];
    const extra = COLS[S.view].find(c => c[0] === active && !["zr", "sr", "d", "name", "base", "z", "sh12M", "cmp", "p3M", "p12M", "ind"].includes(c[0]));
    const last = extra ? [extra[1], extra[2]] : ["12M", r => pct(r.p12M)];
    $("cards").innerHTML = page.map(r => `<div class="card" data-sym="${esc(r.sym)}"><div class="rk">${r[key] ?? "–"}<small>${move(r)}</small></div>
      <div class="nm"><button type="button">${esc(r.name)}</button><div>${esc(r.sym)} ${pill(r)}</div></div>${star(r)}
      <div class="ms"><div><span>${score[0]}</span>${score[1](r)}</div><div><span>CMP</span>${cmp(r)}</div><div><span>3M</span>${pct(r.p3M)}</div><div><span>${last[0]}</span>${last[1](r)}</div></div></div>`).join("");
    $("more").hidden = list.length <= S.shown;
    $("more").textContent = `Show more (${list.length - S.shown} left)`;
  }

  function renderMoves() {
    const el = $("moves"), top = S.topN || 20;
    if (!cmpDate) { el.innerHTML = '<p class="empty">There is no earlier session to compare with. Pick a later date or a shorter comparison.</p>'; return; }
    changes("zr");
    const now = Calc.ordered(rows, "zr"), nowRank = new Map(rows.map(r => [r.sym, r.zr])), old = new Map(before.map(r => [r.sym, r.zr]));
    const entered = now.filter(r => r.zr != null && r.zr <= top && !(old.get(r.sym) <= top && old.get(r.sym) != null));
    const left = Calc.ordered(before, "zr").filter(r => r.zr != null && r.zr <= top && !(nowRank.get(r.sym) != null && nowRank.get(r.sym) <= top));
    const num_d = now.filter(r => typeof r.d === "number" && r.zr <= 200), climb = [...num_d].sort((a, b) => b.d - a.d).slice(0, 15).filter(r => r.d > 0);
    const row = (r, a, b) => `<button class="row" type="button" data-sym="${esc(r.sym)}"><span><b>${esc(r.name)}</b><span class="mut">${esc(r.sym)}</span></span><span>${a ?? "–"} → <b style="display:inline">${b ?? "–"}</b></span></button>`;
    const count = l => `${l.length} stock${l.length === 1 ? "" : "s"}`;
    const panel = (t, sub, l, f, none) => `<div class="panel"><h2>${t}</h2><p class="sub">${sub}</p>${l.length ? l.map(f).join("") : `<p class="sub">${none}</p>`}</div>`;
    el.innerHTML = `<div class="tools"><select id="topN" aria-label="Group size">${[5, 10, 20, 30, 50].map(x => `<option value="${x}"${x === top ? " selected" : ""}>Top ${x}</option>`).join("")}</select></div>
      <p class="count">Weighted rank on ${day(S.date)} against ${day(cmpDate)}.</p><div class="grid">` +
      panel(`Entered the top ${top}`, count(entered), entered, r => row(r, old.get(r.sym), r.zr), "No new names.") +
      panel(`Left the top ${top}`, count(left), left, r => row(r, r.zr, nowRank.has(r.sym) ? nowRank.get(r.sym) : "not in index"), "No names left.") +
      panel("Biggest climbers", "Among stocks now in the top 200", climb, r => row(r, old.get(r.sym), r.zr), "No climbers.") + "</div>";
    $("topN").onchange = e => { S.topN = +e.target.value; renderMoves(); };
  }

  function renderAbout() {
    const w = index.weights;
    $("about").innerHTML = `<h2>Weighted rank</h2>
      <p>For each stock, Sharpe is the period return divided by annualised volatility, with no risk-free rate. It is measured over 1, 3, 6, 9 and 12 months (21, 63, 126, 189 and 252 sessions).</p>
      <p>Each Sharpe becomes a Z-score: how far the stock sits from the average of the chosen universe. The Z-scores are combined with these weights: ${WINDOWS.map(x => `${x} ${Math.round(w[x] * 100)}%`).join(", ")}. Changing the universe recalculates everything.</p>
      <p>Stocks with under 12 months of prices are listed last, without a rank.</p>
      <h2>12M Sharpe rank</h2><p>Ranks on the 12-month Sharpe alone. Sortino uses only the volatility of falling days. GPR is total gains divided by total losses.</p>
      <h2>Data</h2><p>Prices come from Yahoo Finance and index lists from NSE Indices. The site updates after each trading day; the last update was ${esc(index.updated)} IST. Rankings start on ${day(index.dates[0])}.</p>
      <p>Dates before 24 Dec 2026 were recalculated from today's price history, using the nearest saved index list, so they can differ slightly from Excel files made at the time.</p>
      <p>ATH is the highest close in the last five years. Turnover is the 12-month median, in ₹ crore.</p>
      <h2>Corporate actions corrected</h2><p>Yahoo had not adjusted these splits, bonuses or demergers, so earlier prices were scaled by the ratio shown. The ratio comes from the opening price that day.</p>
      <div class="tblx"><table><thead><tr><th class="l">Symbol</th><th class="l">Date</th><th>Ratio</th></tr></thead><tbody>${index.adjusted.map(a => `<tr style="cursor:default"><td class="l">${esc(a[0])}</td><td class="l">${day(a[1])}</td><td>${a[2]}</td></tr>`).join("")}</tbody></table></div>
      <p class="mut">For information only. This is not investment advice.</p>`;
  }

  // ---------- stock detail ----------
  async function openStock(sym) {
    const r = rows.find(x => x.sym === sym) || before.find(x => x.sym === sym);
    if (!r) return;
    const D = $("detail"), fact = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
    D.innerHTML = `<div class="dh"><div><h2 id="dname">${esc(r.name)}</h2><div class="sub">${esc(r.sym)} ${pill(r)} ${esc(r.ind)}</div></div><div style="white-space:nowrap">${star(r)}<button class="btn" type="button" data-close>Close</button></div></div>
      <dl class="facts">${fact("Weighted rank", r.zr ?? "–")}${fact("12M Sharpe rank", r.sr ?? "–")}${fact("CMP", num(r.cmp))}${fact("vs 200 DMA", pct(r.dma))}${fact("From ATH", pct(r.ath))}${fact("Median T/O Cr", num(r.mto, 1))}${fact("Mkt cap Cr", num(r.mc, 0))}${fact("Sortino", num(r.sor))}</dl>
      <h2>Weighted rank over time</h2><p class="sub" style="margin:0 0 8px">In Nifty Total Market 750. Higher on the chart is better.</p><div class="chart" id="chart"><p class="sub">Loading…</p></div>
      <div class="tblx" style="overflow-x:auto"><table><thead><tr><th class="l">Window</th><th>Return</th><th>Daily std dev</th><th>Sharpe</th><th>Z-score</th></tr></thead><tbody>${[...WINDOWS, "24M"].map(w =>
        `<tr style="cursor:default"><td class="l">${w}</td><td>${pct(r["p" + w])}</td><td>${r["sd" + w] == null ? dash : (r["sd" + w] * 100).toFixed(2) + "%"}</td><td>${num(r["sh" + w])}</td><td>${num(r["z" + w])}</td></tr>`).join("")}</tbody></table></div>
      <div class="links"><a href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent("NSE:" + r.sym.replace(/[&-]/g, "_"))}" target="_blank" rel="noopener">TradingView</a><a href="https://www.screener.in/company/${encodeURIComponent(r.sym)}/" target="_blank" rel="noopener">Screener</a></div>`;
    if (!D.open) D.showModal();
    D.scrollTop = 0;
    try { history = history || await json("history.json?v=" + encodeURIComponent(index.updated)); } catch { if ($("chart")) $("chart").innerHTML = '<p class="sub">Could not load the rank history.</p>'; return; }
    if ($("dname")?.textContent === r.name) chart(sym);
  }
  function chart(sym) {
    const el = $("chart"), all = history.ranks[sym] || [], pts = history.dates.map((d, i) => [d, all[i]]);
    const good = pts.filter(x => x[1] != null);
    if (good.length < 2) { el.innerHTML = '<p class="sub">Not enough history yet.</p>'; return; }
    const W = el.clientWidth, H = 190, L = 34, R = 12, T = 10, B = 22, max = Math.max(...good.map(x => x[1])), min = Math.min(...good.map(x => x[1]));
    const lo = Math.max(1, Math.floor(min - (max - min) * .08)), hi = Math.max(lo + 4, Math.ceil(max + (max - min) * .08));
    const x = i => L + i / (pts.length - 1) * (W - L - R), y = v => T + (v - lo) / (hi - lo) * (H - T - B);
    let path = "", pen = false;
    pts.forEach((q, i) => { if (q[1] == null) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(q[1]).toFixed(1)}`; pen = true; });
    const ticks = [lo, Math.round((lo + hi) / 2), hi], months = pts.map((q, i) => i && q[0].slice(0, 7) !== pts[i - 1][0].slice(0, 7) ? i : -1).filter(i => i >= 0);
    const step = Math.ceil(months.length / Math.max(2, Math.floor(W / 70)));
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weighted rank from ${day(good[0][0])} (${good[0][1]}) to ${day(good.at(-1)[0])} (${good.at(-1)[1]})">
      ${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${t}</text>`).join("")}
      ${months.filter((_, i) => i % step === 0).map(i => `<text x="${x(i)}" y="${H - 4}" text-anchor="middle" font-size="11" fill="var(--muted)">${day(pts[i][0], { month: "short" })}</text>`).join("")}
      <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
      <g id="cur" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--muted)"/><circle r="4" fill="var(--accent)" stroke="var(--panel)" stroke-width="2"/></g></svg><div class="tip" hidden></div>`;
    const cur = el.querySelector("#cur"), tip = el.querySelector(".tip");
    el.onpointermove = el.onpointerdown = e => {
      const px = e.clientX - el.getBoundingClientRect().left;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round((px - L) / (W - L - R) * (pts.length - 1))));
      cur.setAttribute("visibility", "visible"); tip.hidden = false;
      cur.children[0].setAttribute("x1", x(i)); cur.children[0].setAttribute("x2", x(i));
      cur.children[1].setAttribute("visibility", pts[i][1] == null ? "hidden" : "inherit");
      if (pts[i][1] != null) { cur.children[1].setAttribute("cx", x(i)); cur.children[1].setAttribute("cy", y(pts[i][1])); }
      tip.textContent = `${day(pts[i][0])}: ${pts[i][1] == null ? "unranked" : "rank " + pts[i][1]}`;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(i) - tip.offsetWidth / 2)) + "px";
    };
    el.onpointerleave = () => { cur.setAttribute("visibility", "hidden"); tip.hidden = true; };
  }

  // ---------- download ----------
  async function download() {
    const b = $("download"), name = `${UNIVERSES[S.universe][1]}_Rankings_${S.date}.xlsx`, data = rows;
    b.disabled = true; b.textContent = "Preparing…";
    try {
      if (!window.ExcelJS) await new Promise((ok, no) => {
        const s = document.createElement("script"); s.src = "vendor/exceljs.min.js"; s.onload = ok; s.onerror = no; document.head.append(s);
      });
      const buf = await Excel.workbook(window.ExcelJS, data).xlsx.writeBuffer();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      status(`Downloaded ${name}`);
    } catch { status("The Excel file could not be created. Try again.", true); }
    b.disabled = false; b.textContent = "Download Excel";
  }

  // ---------- events ----------
  function pick(d) {           // nearest session on or before the chosen day
    const s = index.dates.filter(x => x <= d).at(-1) || index.dates[0];
    S.date = s; load().then(() => { if (s !== d) status(`No ranking for ${day(d)}. Showing ${day(s)}.`); });
  }
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1)), d = h.get("date");
    if (UNIVERSES[h.get("universe")]) S.universe = h.get("universe");
    if (["dash", "mom", "moves", "about"].includes(h.get("view"))) S.view = h.get("view");
    S.date = index.dates.includes(d) ? d : index.dates.at(-1);
  }
  function wire() {
    $("universe").innerHTML = Object.entries(UNIVERSES).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("");
    $("universe").value = S.universe; $("compare").value = S.compare; $("all").checked = S.all;
    $("date").min = index.dates[0]; $("date").max = index.dates.at(-1);
    $("sizes").innerHTML = [...new Set(SIZES)].map(s => `<button type="button" aria-pressed="false" data-size="${s}">${s.replace("Cap", "")}</button>`).join("");
    $("date").onchange = e => e.target.value ? pick(e.target.value) : render();
    const go = k => { S.date = index.dates[index.dates.indexOf(S.date) + k]; load(); };
    $("prev").onclick = () => go(-1); $("next").onclick = () => go(1);
    $("latest").onclick = () => { S.date = index.dates.at(-1); load(); };
    $("universe").onchange = e => { S.universe = e.target.value; store.set("universe", S.universe); load(); };
    $("compare").onchange = e => { S.compare = +e.target.value; store.set("compare", S.compare); load(); };
    $("download").onclick = download;
    $("tabs").onclick = e => { const v = e.target.dataset.view; if (v) { S.view = v; S.sort = null; S.shown = PAGE; store.set("view", v); render(); } };
    $("filterBtn").onclick = () => { const f = $("filters"); f.hidden = !f.hidden; $("filterBtn").setAttribute("aria-expanded", !f.hidden); };
    const again = () => { S.shown = PAGE; renderList(); };
    $("q").oninput = again;
    for (const x of ["industry", "top", "mto", "ath", "p12", "dma", "star"]) $(x).onchange = again;
    $("all").onchange = e => { S.all = e.target.checked; store.set("all", S.all); again(); };
    $("sizes").onclick = e => {
      const s = e.target.dataset.size; if (!s) return;
      S.sizes.has(s) ? S.sizes.delete(s) : S.sizes.add(s);
      e.target.setAttribute("aria-pressed", S.sizes.has(s)); again();
    };
    $("reset").onclick = () => {
      for (const x of ["industry", "top", "mto", "ath", "p12", "q"]) $(x).value = "";
      $("dma").checked = $("star").checked = false; S.sizes.clear();
      for (const b of $("sizes").children) b.setAttribute("aria-pressed", "false");
      again();
    };
    const sortBy = (k, flip) => {
      const c = COLS[S.view].find(c => c[0] === k);
      S.dir = flip && (S.sort || RANK[S.view]) === k ? -(S.sort ? S.dir : 1) : c[3]; S.sort = k; again();
    };
    $("sort").onchange = e => sortBy(e.target.value);
    $("more").onclick = () => { S.shown += PAGE; renderList(); };
    document.addEventListener("click", e => {
      const st = e.target.closest("[data-star]");
      if (st) {
        const s = st.dataset.star; S.stars.has(s) ? S.stars.delete(s) : S.stars.add(s);
        store.set("stars", [...S.stars]);
        for (const b of document.querySelectorAll("[data-star]")) if (b.dataset.star === s) { b.setAttribute("aria-pressed", S.stars.has(s)); b.textContent = S.stars.has(s) ? "★" : "☆"; }
        if ($("star").checked && COLS[S.view]) renderList();
        return;
      }
      const so = e.target.closest("[data-sort]"); if (so) return sortBy(so.dataset.sort, true);
      if (e.target.closest("[data-close]") || e.target === $("detail")) return $("detail").close();
      const row = e.target.closest("[data-sym]"); if (row) openStock(row.dataset.sym);
    });
    $("theme").onclick = () => {
      const root = document.documentElement, dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      root.dataset.theme = dark ? "light" : "dark";
      try { localStorage.setItem("mr-theme", root.dataset.theme); } catch { /* private mode */ }
    };
    window.addEventListener("hashchange", () => { readHash(); $("universe").value = S.universe; load(); });
    // A page left open on a phone picks up the new session when it is reopened.
    document.addEventListener("visibilitychange", async () => {
      if (document.hidden) return;
      try {
        const fresh = await json("index.json", { cache: "no-cache" });
        if (fresh.updated === index.updated) return;
        const onLatest = S.date === index.dates.at(-1);
        stocks = await json("stocks.json", { cache: "no-cache" }); index = fresh; history = null;
        $("date").max = index.dates.at(-1);
        if (onLatest) S.date = index.dates.at(-1);
        load();
      } catch { /* offline: keep what is shown */ }
    });
  }

  Gate.ready.then(async () => {
    try {
      [index, stocks] = await Promise.all([json("index.json", { cache: "no-cache" }), json("stocks.json", { cache: "no-cache" })]);
    } catch { $("asof").textContent = ""; status("Could not load the rankings. Check your connection and reload.", true); return; }
    readHash(); wire(); load();
  });
})();
