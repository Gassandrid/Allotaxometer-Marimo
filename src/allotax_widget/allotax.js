// Allotaxonograph (Dodds et al. 2023): a rank-rank histogram with contours of constant
// contribution, the types that contribute most, and the balance of the two systems.
// element, normalization, contributions and PICK mirror core.py; tests/test_core.py runs both
// on the same data.

export function element(r1, r2, alpha) {
  const x = 1 / r1, y = 1 / r2;
  if (alpha === 0) return Math.abs(Math.log(x / y));
  if (alpha === Infinity) return x === y ? 0 : Math.max(x, y);
  return ((alpha + 1) / alpha) * Math.abs(x ** alpha - y ** alpha) ** (1 / (alpha + 1));
}

export function normalization(d, alpha) {
  const [r1, r2] = d.ranks, [c1, c2] = d.counts;
  const n1 = c1.filter((c) => c > 0).length, n2 = c2.filter((c) => c > 0).length;
  let sum = 0;
  for (let i = 0; i < r1.length; i++) {
    if (c1[i] > 0) sum += element(r1[i], n1 + n2 / 2, alpha);
    if (c2[i] > 0) sum += element(r2[i], n2 + n1 / 2, alpha);
  }
  return sum;
}

export function contributions(d, alpha, norm = normalization(d, alpha)) {
  return Float64Array.from(d.ranks[0], (r1, i) => element(r1, d.ranks[1][i], alpha) / norm);
}

// Query kind -> test of type i. A query holds one kind; the empty query picks nothing.
export const PICK = {
  box: (d, { shift: [s0, s1], depth: [d0, d1] }) => (i) => {
    const u = Math.log10(d.ranks[0][i]), v = Math.log10(d.ranks[1][i]);
    return u - v >= s0 && u - v <= s1 && (u + v) / 2 >= d0 && (u + v) / 2 <= d1;
  },
  cells: (d, cells) => {
    const keys = new Set(cells.map(([i, j]) => i * 1e5 + j));
    return (i) => keys.has(d.cells[0][i] * 1e5 + d.cells[1][i]);
  },
  types: (d, types) => {
    const names = new Set(types);
    return (i) => names.has(d.types[i]);
  },
  delta: (d, level, delta) => (i) => delta[i] >= level,
};

export function pick(d, query, delta) {
  const out = new Uint8Array(d.types.length);
  for (const [kind, value] of Object.entries(query)) {
    const test = PICK[kind](d, value, delta);
    for (let i = 0; i < out.length; i++) out[i] = test(i);
  }
  return out;
}

// (u, v) = log10 ranks on the side u > v where the unnormalized element equals c.
function iso(c, alpha, M) {
  const q = alpha > 0 && alpha < Infinity ? ((c * alpha) / (alpha + 1)) ** (alpha + 1) : 0;
  const points = [];
  for (let s = 0; s <= 240; s++) {
    const u = (M * s) / 240;
    const v = alpha === 0 ? u - c / Math.LN10
      : alpha === Infinity ? -Math.log10(c)
      : -Math.log10(10 ** (-alpha * u) + q) / alpha;
    if (v >= 0 && v < u) points.push([u, v]);
  }
  return points;
}

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text !== null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}
function html(tag, attrs = {}, parent = null, text = null) {
  const n = document.createElement(tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text !== null) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

const int = (x) => Math.round(x).toLocaleString("en-US");
const rank = (r) => r.toLocaleString("en-US", { maximumFractionDigits: 1 });
const pct = (x, digits = 1) => (100 * x).toFixed(digits) + "%";
const decade = (n) => (n < 3 ? String(10 ** n) : 10 ** (n - 3) + "k");
const rgb = (text) => (text.startsWith("#")
  ? [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16))
  : text.match(/[\d.]+/g).slice(0, 3).map(Number));
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * Math.min(1, t)));
const rgba = (c, a) => "rgba(" + c.join(",") + "," + a + ")";
const asc = (a, b) => a - b;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const MODES = ["region", "cells", "contour"];
const PAD = 84;    // room beside the histogram for type names
const BAND = 13;   // height of one name band
const ROW = 16;    // height of one list row

function render({ model, el }) {
  const root = html("div", { class: "allotax" }, el);
  const head = html("div", { class: "ax-head" }, root);
  const dial = html("label", { class: "ax-dial" }, head);
  html("span", { class: "mi" }, dial, "α");
  const range = html("input", { type: "range", class: "ax-range", min: 0, step: 1, "aria-label": "alpha" }, dial);
  const dialValue = html("output", { class: "ax-value" }, dial);
  const pills = html("div", { class: "ax-pills", role: "group", "aria-label": "Selection gesture" }, head);
  for (const m of MODES) html("button", { type: "button", "data-mode": m }, pills, m);
  const total = html("div", { class: "ax-total" }, head);
  const body = html("div", { class: "ax-body" }, root);
  const stage = html("div", { class: "ax-stage" }, body);
  const canvas = html("canvas", {}, stage);
  const overlay = svg("svg", { class: "ax-overlay", tabindex: 0, role: "img", "aria-label": "Rank-rank histogram" }, stage);
  const layer = Object.fromEntries(["frame", "contours", "names", "picked", "hover"].map((k) => [k, svg("g", { class: "ax-" + k }, overlay)]));
  const side = html("div", { class: "ax-side" }, body);
  const list = svg("svg", { class: "ax-list" }, side);
  const balance = svg("svg", { class: "ax-balance" }, side);
  const readout = html("p", { class: "ax-readout" }, root);

  let d = null, U, V, M, cells, maxCount, geo, names;     // data and layout
  let alphas, ai, alpha, norm, delta, D, order;           // the dial
  let query = {}, picked, pickedCount, pickedShare;       // the selection
  let hover = null, drag = null, frame = 0;
  const rows = new Map();

  const X = (u, v) => geo.cx + (u - v) * geo.k;
  const Y = (u, v) => geo.top + (u + v) * geo.k;
  const line = (points, flip) => points.map(([u, v], i) =>
    (i ? "L" : "M") + (flip ? X(v, u) : X(u, v)).toFixed(1) + "," + (flip ? Y(v, u) : Y(u, v)).toFixed(1)).join("");
  const diamond = (i, j) => {
    const w = 1 / d.bins, p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    return "M" + p.map(([a, b]) => X(a * w, b * w).toFixed(1) + "," + Y(a * w, b * w).toFixed(1)).join("L") + "Z";
  };
  const key = (t) => d.cells[0][t] * 1e5 + d.cells[1][t];

  function load() {
    d = model.get("data");
    if (!d.types) { d = null; return; }
    alphas = model.get("alphas").map(([label, value]) => [label, value ?? Infinity]);
    ai = model.get("alpha_index");
    query = model.get("query");
    U = Float64Array.from(d.ranks[0], Math.log10);
    V = Float64Array.from(d.ranks[1], Math.log10);
    M = Math.max(U.reduce((a, b) => Math.max(a, b)), V.reduce((a, b) => Math.max(a, b))) + 0.05;
    cells = new Map();
    for (let t = 0; t < d.types.length; t++) {
      if (!cells.has(key(t))) cells.set(key(t), { i: d.cells[0][t], j: d.cells[1][t], members: [] });
      cells.get(key(t)).members.push(t);
    }
    maxCount = 1;
    for (const c of cells.values()) maxCount = Math.max(maxCount, c.members.length);
    range.max = alphas.length - 1;
    hover = null;
    layout();
  }

  function layout() {
    const width = root.clientWidth || 900, wide = width >= 780;
    const listW = wide ? 300 : width, stageW = wide ? width - listW - 28 : width;
    const S = Math.max(240, Math.min(560, stageW - 2 * PAD));
    geo = { width, listW, stageW, S, k: S / (2 * M), cx: stageW / 2, top: 28, height: S + 52 };
    for (const g of rows.values()) g.remove();
    rows.clear();
    paintFrame();
    placeNames();
    paintBalance();
    setAlpha();
  }

  function setAlpha() {
    alpha = alphas[ai][1];
    norm = normalization(d, alpha);
    delta = contributions(d, alpha, norm);
    D = delta.reduce((a, b) => a + b, 0);
    order = Uint32Array.from(delta.keys()).sort((a, b) => delta[b] - delta[a]);
    range.value = ai;
    dialValue.textContent = alphas[ai][0];
    total.replaceChildren(html("i", { class: "mi" }, null, "D"), html("sup", {}, null, "R"),
      html("sub", {}, null, alphas[ai][0]), " = " + D.toFixed(3));
    paintContours();
    paintNames();
    setQuery(query);
  }

  function setQuery(q) {
    query = q;
    picked = pick(d, q, delta);
    pickedCount = 0;
    pickedShare = 0;
    for (let t = 0; t < picked.length; t++) if (picked[t]) { pickedCount++; pickedShare += delta[t]; }
    paintCells();
    paintPicked();
    paintList();
    paintHover();
  }

  const dimmed = () => pickedCount > 0 && !query.types;

  function paintCells() {
    const ratio = window.devicePixelRatio || 1, { stageW, height, cx, top, k, S } = geo;
    canvas.width = stageW * ratio;
    canvas.height = height * ratio;
    const style = getComputedStyle(root), tone = (name) => rgb(style.getPropertyValue(name).trim());
    const page = tone("--ax-page"), ink = tone("--ax-ink"), hue = [tone("--ax-one"), ink, tone("--ax-two")];
    const g = canvas.getContext("2d");
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const sign of [-1, 1]) {                         // each system's half
      g.fillStyle = rgba(hue[sign + 1], 0.09);
      g.beginPath();
      g.moveTo(cx, top);
      g.lineTo(cx + (sign * S) / 2, top + S / 2);
      g.lineTo(cx, top + S);
      g.fill();
    }
    g.setTransform(ratio * k, ratio * k, -ratio * k, ratio * k, ratio * cx, ratio * top);   // (u, v) to pixels
    const w = 1 / d.bins, dim = dimmed();
    for (const c of cells.values()) {
      const t = maxCount > 1 ? Math.log(c.members.length) / Math.log(maxCount) : 1;
      const base = hue[Math.sign(c.i - c.j) + 1];
      const colour = t < 0.5 ? mix(page, base, 0.3 + 1.4 * t) : mix(base, ink, (t - 0.5) * 1.3);
      g.fillStyle = rgba(colour, dim && !c.members.some((m) => picked[m]) ? 0.16 : 1);
      g.fillRect(c.i * w, c.j * w, w, w);
    }
  }

  function paintFrame() {
    const { stageW, listW, height, cx, top, S } = geo, g = layer.frame, titles = d.titles;
    stage.style.width = stageW + "px";
    stage.style.height = height + "px";
    side.style.width = listW + "px";
    overlay.setAttribute("viewBox", "0 0 " + stageW + " " + height);
    g.replaceChildren();
    for (let n = 1; n < M; n++) {
      svg("line", { class: "decade", x1: X(n, 0), y1: Y(n, 0), x2: X(n, M), y2: Y(n, M) }, g);
      svg("line", { class: "decade", x1: X(0, n), y1: Y(0, n), x2: X(M, n), y2: Y(M, n) }, g);
    }
    svg("polygon", { class: "frame", points: [[0, 0], [M, 0], [M, M], [0, M]].map(([u, v]) => X(u, v) + "," + Y(u, v)).join(" ") }, g);
    svg("line", { class: "ref", x1: cx, y1: top, x2: cx, y2: top + S }, g);
    for (let n = 0; n < M; n++) {                         // rank ticks along the two lower edges
      svg("text", { class: "note", x: X(n, M) - 6, y: Y(n, M) + 10, "text-anchor": "end" }, g, decade(n));
      svg("text", { class: "note", x: X(M, n) + 6, y: Y(M, n) + 10, "text-anchor": "start" }, g, decade(n));
    }
    for (const s of [0, 1]) {
      const sign = 2 * s - 1, x = cx + sign * (S / 4 + 26), y = top + (3 * S) / 4 + 26;
      svg("text", { class: "lane", x, y, "text-anchor": "middle", transform: "rotate(" + -sign * 45 + " " + x + " " + y + ")" }, g, "rank in " + titles[s]);
      svg("rect", { class: s ? "two" : "one", x: cx + sign * 18 - 4.5, y: top - 11, width: 9, height: 9 }, g);
      svg("text", { class: "ax-title", x: cx + sign * 30, y: top - 2.5, "text-anchor": s ? "start" : "end" }, g, titles[s]);
    }
  }

  function paintContours() {
    layer.contours.replaceChildren();
    for (let n = 1; n <= 10; n++) {                       // anchored at even steps along the lower edges
      const points = iso(element(10 ** M, 10 ** ((M * n) / 11), alpha), alpha, M);
      for (const flip of [false, true]) svg("path", { class: "contour", d: line(points, flip) }, layer.contours);
    }
  }

  // One name per band and side: the type furthest from the midline, unless it would cover an axis label.
  function placeNames() {
    const furthest = new Map();
    for (let t = 0; t < U.length; t++) {
      if (U[t] === V[t]) continue;
      const band = Math.floor(((U[t] + V[t]) * geo.k) / BAND) * 2 + (U[t] > V[t]);
      if (!furthest.has(band) || Math.abs(U[t] - V[t]) > Math.abs(U[furthest.get(band)] - V[furthest.get(band)])) furthest.set(band, t);
    }
    const taken = [...layer.frame.querySelectorAll("text")].map((n) => n.getBoundingClientRect());
    layer.names.replaceChildren();
    names = new Map();
    for (const [band, t] of furthest) {
      const right = U[t] > V[t];
      const text = svg("text", { x: X(U[t], V[t]) + (right ? 7 : -7), y: geo.top + (Math.floor(band / 2) + 0.5) * BAND + 3.5,
        "text-anchor": right ? "start" : "end" }, layer.names, d.types[t]);
      const b = text.getBoundingClientRect();
      if (taken.some((r) => b.left < r.right + 3 && r.left < b.right + 3 && b.top < r.bottom && r.top < b.bottom)) text.remove();
      else names.set(t, text);
    }
  }

  function paintNames() {
    const most = delta[order[0]] || 1;
    for (const [t, text] of names) text.setAttribute("opacity", (0.15 + 0.85 * Math.sqrt(delta[t] / most)).toFixed(2));
  }

  // Query kind -> its mark on the histogram.
  const MARK = {
    box: ({ shift, depth }) => {                        // a box kept from other data can reach past this histogram
      const [s0, s1] = shift.map((s) => clamp(s, -M, M)), [d0, d1] = depth.map((x) => clamp(x, 0, M));
      svg("rect", { class: "mark", x: geo.cx + s0 * geo.k, y: geo.top + 2 * d0 * geo.k, width: (s1 - s0) * geo.k, height: 2 * (d1 - d0) * geo.k }, layer.picked);
    },
    cells: (chosen) => svg("path", { class: "mark", d: chosen.filter(([i, j]) => cells.has(i * 1e5 + j)).map(([i, j]) => diamond(i, j)).join("") }, layer.picked),
    types: () => picked.forEach((on, t) => on && svg("circle", { class: "mark", cx: X(U[t], V[t]), cy: Y(U[t], V[t]), r: 4.5 }, layer.picked)),
    delta: (level) => [false, true].forEach((flip) => svg("path", { class: "mark", d: line(iso(level * norm, alpha, M), flip) }, layer.picked)),
  };

  function paintPicked() {
    layer.picked.replaceChildren();
    for (const [kind, value] of Object.entries(query)) MARK[kind](value);
  }

  function paintHover() {
    layer.hover.replaceChildren();
    const titles = d.titles;
    let text = pickedCount ? int(pickedCount) + " of " + int(picked.length) + " types selected, " + pct(pickedShare / D) + " of D" : "";
    if (hover && hover.cell !== undefined) {
      const c = cells.get(hover.cell), members = [...c.members].sort((a, b) => delta[b] - delta[a]);
      svg("path", { class: "outline", d: diamond(c.i, c.j) }, layer.hover);
      text = int(members.length) + (members.length > 1 ? " types: " : " type: ") + members.slice(0, 8).map((t) => d.types[t]).join(", ")
        + (members.length > 8 ? " and " + int(members.length - 8) + " more" : "");
    } else if (hover) {
      const t = hover.type, x = X(U[t], V[t]), y = Y(U[t], V[t]);
      svg("circle", { class: "outline", cx: x, cy: y, r: 5 }, layer.hover);
      text = d.types[t] + ": " + int(d.counts[0][t]) + " in " + titles[0] + " (rank " + rank(d.ranks[0][t]) + "), "
        + int(d.counts[1][t]) + " in " + titles[1] + " (rank " + rank(d.ranks[1][t]) + "), " + pct(delta[t] / D, 2) + " of D";
    }
    readout.textContent = text || " ";
    for (const [t, g] of rows) g.classList.toggle("lit", !!hover && (hover.type === t || hover.cell === key(t)));
  }

  function paintList() {
    const top = model.get("top"), { listW } = geo, mid = listW / 2, within = dimmed(), shown = [];
    for (const t of order) {
      if (!within || picked[t]) shown.push(t);
      if (shown.length === top) break;
    }
    list.setAttribute("viewBox", "0 0 " + listW + " " + top * ROW);
    const scale = shown.length ? (0.4 * mid) / (delta[shown[0]] || 1) : 0, keep = new Set(shown);
    for (const [t, g] of rows) if (!keep.has(t)) { g.remove(); rows.delete(t); }
    shown.forEach((t, n) => {
      const right = U[t] > V[t], sign = right ? 1 : -1, length = delta[t] * scale;
      let g = rows.get(t);
      if (!g) {
        g = svg("g", { class: "row " + (right ? "two" : "one"), "data-type": t, tabindex: 0, role: "button" }, list);
        svg("rect", { class: "hit", width: listW, height: ROW }, g);
        g.bar = svg("rect", { class: "bar", y: 3, height: ROW - 6 }, g);
        svg("rect", { class: "pin", x: mid - 1, width: 2, height: ROW }, g);
        const only = d.counts[0][t] === 0 || d.counts[1][t] === 0;   // exclusive to one system
        g.name = svg("text", { class: "name", y: ROW - 4.5, "text-anchor": right ? "start" : "end" }, g,
          only ? (right ? d.types[t] + " ▷" : "◁ " + d.types[t]) : d.types[t]);
        svg("text", { class: "note", x: mid - sign * 6, y: ROW - 4.5, "text-anchor": right ? "end" : "start" }, g,
          rank(d.ranks[0][t]) + " ⇋ " + rank(d.ranks[1][t]));
        rows.set(t, g);
      }
      g.style.transform = "translateY(" + n * ROW + "px)";
      g.bar.setAttribute("x", right ? mid : mid - length);
      g.bar.setAttribute("width", length);
      g.name.setAttribute("x", mid + sign * (length + 5));
      g.setAttribute("aria-pressed", !!query.types && picked[t] === 1);
    });
  }

  function paintBalance() {
    const [c1, c2] = d.counts, { listW } = geo, mid = listW / 2, span = mid - 46;
    const sum = (a) => a.reduce((x, y) => x + y, 0), n = (a) => a.filter((c) => c > 0).length;
    const both = c1.filter((c, i) => c > 0 && c2[i] > 0).length, t1 = sum(c1), t2 = sum(c2);
    const bars = [["total count", t1 / (t1 + t2), t2 / (t1 + t2)], ["all types", n(c1) / c1.length, n(c2) / c2.length],
      ["exclusive types", (n(c1) - both) / (n(c1) || 1), (n(c2) - both) / (n(c2) || 1)]];
    balance.setAttribute("viewBox", "0 0 " + listW + " " + (bars.length * 26 + 8));
    balance.replaceChildren();
    bars.forEach(([label, left, right], row) => {
      const y = 8 + row * 26;
      svg("text", { class: "lane", x: mid, y: y + 9, "text-anchor": "middle" }, balance, label);
      svg("rect", { class: "one", x: mid - left * span, y: y + 13, width: left * span, height: 7 }, balance);
      svg("rect", { class: "two", x: mid, y: y + 13, width: right * span, height: 7 }, balance);
      svg("text", { class: "note", x: mid - left * span - 4, y: y + 20, "text-anchor": "end" }, balance, pct(left));
      svg("text", { class: "note", x: mid + right * span + 4, y: y + 20, "text-anchor": "start" }, balance, pct(right));
    });
  }

  function paintMode() {
    for (const b of pills.children) b.setAttribute("aria-pressed", b.dataset.mode === model.get("mode"));
  }

  // Pointer position in the histogram's own units.
  function at(event) {
    const box = overlay.getBoundingClientRect();
    const x = (event.clientX - box.left - geo.cx) / geo.k, y = (event.clientY - box.top - geo.top) / geo.k;
    const u = (y + x) / 2, v = (y - x) / 2, i = Math.floor(u * d.bins), j = Math.floor(v * d.bins);
    return { u: clamp(u, 0, M), v: clamp(v, 0, M), shift: clamp(x, -M, M), depth: clamp(y / 2, 0, M), cell: cells.has(i * 1e5 + j) ? [i, j] : null };
  }
  const withCell = (base, cell, toggle) => {
    const chosen = new Map((base.cells || []).map((c) => [c[0] * 1e5 + c[1], c]));
    if (cell && toggle && chosen.has(cell[0] * 1e5 + cell[1])) chosen.delete(cell[0] * 1e5 + cell[1]);
    else if (cell) chosen.set(cell[0] * 1e5 + cell[1], cell);
    return chosen.size ? { cells: [...chosen.values()] } : {};
  };
  // Mode -> the query a drag builds (from the press, the pointer now and the query so far) and what a tap does.
  const GESTURE = {
    region: {
      move: (from, now) => ({ box: { shift: [from.shift, now.shift].sort(asc), depth: [from.depth, now.depth].sort(asc) } }),
      tap: () => ({}),
    },
    cells: {
      move: (from, now, base) => withCell(base, now.cell, false),
      tap: (now, base) => withCell(base, now.cell, true),
    },
    contour: {
      move: (from, now) => ({ delta: element(10 ** now.u, 10 ** now.v, alpha) / norm }),
      tap: (now) => ({ delta: element(10 ** now.u, 10 ** now.v, alpha) / norm }),
    },
  };

  function commit(q) {
    setQuery(q);
    model.set("query", q);
    model.save_changes();
  }
  const onDown = (e) => {
    if (!d) return;
    overlay.setPointerCapture(e.pointerId);
    drag = { from: at(e), x: e.clientX, y: e.clientY, base: query, moved: false };
  };
  const onMove = (e) => {
    if (!d) return;
    const now = at(e);
    if (drag) {
      drag.moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3;
      if (!drag.moved) return;
      drag.base = GESTURE[model.get("mode")].move(drag.from, now, drag.base);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setQuery(drag ? drag.base : query));
    } else {
      const next = now.cell ? now.cell[0] * 1e5 + now.cell[1] : undefined;
      if ((hover ? hover.cell : undefined) === next && !(hover && hover.type !== undefined)) return;
      hover = now.cell ? { cell: next } : null;
      paintHover();
    }
  };
  const onUp = (e) => {
    if (!drag) return;
    cancelAnimationFrame(frame);
    const gesture = GESTURE[model.get("mode")];
    commit(drag.moved ? drag.base : gesture.tap(at(e), drag.base));
    drag = null;
  };
  const onLeave = () => { if (!drag && hover) { hover = null; paintHover(); } };
  const clear = () => d && commit({});
  const onKey = (e) => { if (e.key === "Escape") clear(); };

  const rowOf = (e) => e.target.closest && e.target.closest(".row");
  const onRowOver = (e) => { const g = rowOf(e); if (g) { hover = { type: +g.dataset.type }; paintHover(); } };
  const onRowPick = (e) => {
    const g = rowOf(e);
    if (!g || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    const names = new Set(query.types || []), name = d.types[+g.dataset.type];
    if (!names.delete(name)) names.add(name);
    commit(names.size ? { types: [...names] } : {});
  };

  overlay.addEventListener("pointerdown", onDown);
  overlay.addEventListener("pointermove", onMove);
  overlay.addEventListener("pointerup", onUp);
  overlay.addEventListener("pointercancel", onUp);
  overlay.addEventListener("pointerleave", onLeave);
  overlay.addEventListener("dblclick", clear);
  overlay.addEventListener("keydown", onKey);
  list.addEventListener("pointerover", onRowOver);
  list.addEventListener("focusin", onRowOver);
  list.addEventListener("pointerleave", onLeave);
  list.addEventListener("focusout", onLeave);
  list.addEventListener("click", onRowPick);
  list.addEventListener("keydown", onRowPick);
  range.addEventListener("input", () => { if (d) { ai = +range.value; setAlpha(); } });
  range.addEventListener("change", () => { model.set("alpha_index", ai); model.save_changes(); });
  pills.addEventListener("click", (e) => {
    if (!e.target.dataset.mode) return;
    model.set("mode", e.target.dataset.mode);
    model.save_changes();
  });

  const onAlpha = () => { if (d && model.get("alpha_index") !== ai) { ai = model.get("alpha_index"); setAlpha(); } };
  const onQuery = () => { if (d && model.get("query") !== query) setQuery(model.get("query")); };
  const onTop = () => d && paintList();
  model.on("change:data", load);
  model.on("change:alpha_index", onAlpha);
  model.on("change:query", onQuery);
  model.on("change:mode", paintMode);
  model.on("change:top", onTop);

  const resized = new ResizeObserver(() => { if (d && root.clientWidth && root.clientWidth !== geo.width) layout(); });
  resized.observe(root);
  const themed = new MutationObserver(() => d && paintCells());      // the canvas cannot follow CSS variables
  for (const node of [document.body, document.documentElement])
    themed.observe(node, { attributes: true, attributeFilter: ["class", "data-theme"] });

  paintMode();
  load();

  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    themed.disconnect();
    model.off("change:data", load);
    model.off("change:alpha_index", onAlpha);
    model.off("change:query", onQuery);
    model.off("change:mode", paintMode);
    model.off("change:top", onTop);
    root.remove();
  };
}

export default { render };
