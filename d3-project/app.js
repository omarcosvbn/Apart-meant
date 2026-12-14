const COLOR = { n: "#1B7F5C", i: "#D9822B", c: "#3D5FC4" };
const DARK = { n: "#0F5239", i: "#9A5410", c: "#263F8A" };
const KEYS = ["n", "i", "c"];
const NAMES = { n: "Nature", i: "Accessibility", c: "Comfort" };
const GREY = "#8c918d";
const GRID = 8;   // baseline grid step in px, matches --bl in style.css
const INK = "#1d2420", MUTED = "#3b443e", BG = "#FBFBF9";

const { meta, rows } = window.DATA;
const norm = (p) => { const t = d3.sum(p); return p.map((v) => v / t); };
rows.forEach((r) => {
  r.g = KEYS.map((k) => d3.mean(r[k]));          // group score = mean of its axes
  const t = d3.sum(r.g);
  r.s = r.g.map((v) => v / t);                    // composition shares
});
const meanS = [0, 1, 2].map((g) => d3.mean(rows, (r) => r.s[g]));
const EPS = 1e-6;
// spread in log-ratio space: p ∝ centre * (b / centre)^f never leaves the triangle, so no dot gets clamped onto an edge
const devs = rows.flatMap((r) => r.s.map((v, g) => Math.abs(Math.log((v + EPS) / meanS[g])))).sort(d3.ascending);
const autoK = Math.max(1, Math.min(12, 1.6 / (d3.quantile(devs, 0.98) || 0.1)));
const spread = (b, centre, f) => norm(b.map((v, g) => centre[g] * Math.pow((v + EPS) / (centre[g] + EPS), f)));

let sel = [];            // selected buildings: one normally, up to two in compare mode
let cmpMode = false;

/* ---------- ternary ---------- */
const T = [340, 48.4], L = [40, 568], R = [640, 568];
const svg = d3.select("#tern");
const P = (a, b, c) => [a * T[0] + b * L[0] + c * R[0], a * T[1] + (b + c) * 568];

// everything drawn inside #scene is what the magnifier shows
const scene = svg.append("g").attr("id", "scene");
scene.append("rect").attr("width", 680).attr("height", 630).attr("fill", BG);
scene.append("polygon").attr("points", [T, L, R].map((p) => p.join(",")).join(" "))
  .attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1);
const grid = scene.append("g").attr("stroke", "#ebece7");
[0.2, 0.4, 0.6, 0.8].forEach((k) => {
  [[[k, 1 - k, 0], [k, 0, 1 - k]], [[1 - k, k, 0], [0, k, 1 - k]], [[1 - k, 0, k], [0, 1 - k, k]]].forEach(([a, b]) => {
    const p = P(...a), q = P(...b);
    grid.append("line").attr("x1", p[0]).attr("y1", p[1]).attr("x2", q[0]).attr("y2", q[1]);
  });
});
const label = (x, y, anchor, text) => scene.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor)
  .attr("font-size", 14).attr("font-weight", 500).attr("letter-spacing", 1.2).attr("fill", INK).text(text);
const ternLabels = [label(340, 28, "middle", "NATURE"), label(40, 612, "start", "ACCESSIBILITY"), label(640, 612, "end", "COMFORT")]
  .map((t) => { const n = t.node(); n.y0 = +t.attr("y"); return n; });

const dotG = scene.append("g");
const link = scene.append("line").attr("stroke", INK).attr("stroke-width", 1).attr("stroke-dasharray", "4 3").style("display", "none");
// one marker per possible selection: ring + numbered badge (badge only shown in compare mode)
const markers = [0, 1].map((i) => {
  const g = scene.append("g").style("display", "none").attr("pointer-events", "none");
  g.append("circle").attr("r", 8).attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1.5)
    .attr("stroke-dasharray", i ? "3 2" : null);
  const badge = g.append("g").attr("transform", "translate(11,-11)");
  badge.append("circle").attr("r", 7).attr("fill", i ? BG : INK).attr("stroke", INK).attr("stroke-width", 1.2);
  badge.append("text").attr("text-anchor", "middle").attr("dy", "0.35em").attr("font-size", 9).attr("font-weight", 600)
    .attr("fill", i ? INK : BG).text(i + 1);
  return { g, badge };
});

/* ---------- magnifier ---------- */
let power = 2.5;
const LENS_R = 70;
// the lens is clipped to the triangle, so it never spills over the labels or outside the plot
svg.append("clipPath").attr("id", "triClip").append("polygon").attr("points", [T, L, R].map((p) => p.join(",")).join(" "));
const lensWrap = svg.append("g").attr("clip-path", "url(#triClip)").attr("pointer-events", "none");
const lens = lensWrap.append("g").style("display", "none");
lens.append("clipPath").attr("id", "lensClip").append("circle").attr("r", LENS_R);
const lensView = lens.append("g").attr("clip-path", "url(#lensClip)");
const lensUse = lensView.append("use").attr("href", "#scene");
lens.append("circle").attr("r", LENS_R).attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1.5);
lens.append("path").attr("d", "M-5,0H5M0,-5V5").attr("stroke", INK).attr("stroke-width", 1);
const inTriangle = (mx, my) => d3.polygonContains([T, L, R], [mx, my]);
function moveLens(mx, my) {
  if (!inTriangle(mx, my)) { lens.style("display", "none"); return; }
  // clip circle and border sit at the cursor; the cloned scene is scaled around the same point
  lens.style("display", null).attr("transform", `translate(${mx},${my})`);
  lensUse.attr("transform", `scale(${power}) translate(${-mx},${-my})`);
}

const hit = svg.append("rect").attr("width", 680).attr("height", 630).attr("fill", "transparent");

let delaunay;
rows.forEach((r) => {
  r.b = norm(spread(r.s, meanS, autoK).map((v, g) => v / meanS[g] / 3));
  r.dom = r.s.map((v, g) => v - meanS[g]).reduce((best, v, g, arr) => (v > arr[best] ? g : best), 0); // fixed colour
  r.p = r.b;
  [r.x, r.y] = P(...r.p);
});
delaunay = d3.Delaunay.from(rows, (r) => r.x, (r) => r.y);

const dots = dotG.selectAll("circle").data(rows).join("circle")
  .attr("r", 3).attr("fill-opacity", 0.55)
  .attr("cx", (r) => r.x).attr("cy", (r) => r.y).attr("fill", (r) => COLOR[KEYS[r.dom]]);

/* ---------- radars ---------- */
const DEFS = {
  "Greenery": "Share of the view that is vegetation",
  "Mountains": "Share of the view that shows mountains",
  "Water": "Share of the view that shows lakes or rivers",
  "Shops": "Shops within walking distance",
  "Amenities": "Cafés, schools, services and other everyday amenities",
  "Tourism": "Attractions, museums and hotels",
  "Leisure": "Parks, playgrounds and sports facilities",
  "Healthcare": "Doctors, pharmacies and hospitals",
  "Historic": "Monuments and heritage sites",
  "Aerialway": "Cable cars and lifts",
  "Light": "Average sun exposure across the year",
  "Sound (quiet)": "Quietness: low traffic and train noise, day and night",
  "Temperature": "Average yearly temperature, warmer scores higher",
};
const CX = 190, CY = 132, RAD = 78;
const radars = {};
KEYS.forEach((k) => {
  const labels = meta.axes[k], n = labels.length;
  const art = d3.select(`article[data-k=${k}]`);
  // radar + definitions sit side by side inside .body; build it if the page doesn't have it yet
  if (art.select(".body").empty()) {
    const body = art.append("div").attr("class", "body");
    body.node().appendChild(art.select("svg").node());
  }
  const s = art.select(".body svg");
  const ang = (j) => -Math.PI / 2 + (j * 2 * Math.PI) / n;
  const at = (j, rr) => [CX + rr * Math.cos(ang(j)), CY + rr * Math.sin(ang(j))];
  [0.5, 1].forEach((f) => s.append("polygon").attr("fill", "none").attr("stroke", f === 1 ? "#e4e6e1" : MUTED)
    .attr("stroke-width", 1).attr("stroke-dasharray", f === 1 ? null : "3 3")
    .attr("points", d3.range(n).map((j) => at(j, RAD * f).join(",")).join(" ")));
  d3.range(n).forEach((j) => { const p = at(j, RAD); s.append("line").attr("x1", CX).attr("y1", CY).attr("x2", p[0]).attr("y2", p[1]).attr("stroke", "#e4e6e1"); });
  const poly = s.append("polygon").attr("fill", COLOR[k]).attr("fill-opacity", 0.14).attr("stroke", COLOR[k])
    .attr("stroke-width", 1.75).attr("stroke-linejoin", "round");
  // second building in compare mode: dashed ink outline, no fill
  const poly2 = s.append("polygon").attr("fill", "none").attr("stroke", INK)
    .attr("stroke-width", 1.5).attr("stroke-dasharray", "5 3").attr("stroke-linejoin", "round");
  const txt = labels.map((name, j) => {
    const [x, y] = at(j, RAD + 12);
    const ca = (x - CX) / (RAD + 12), sa = (y - CY) / (RAD + 12);
    const anchor = ca > 0.2 ? "start" : ca < -0.2 ? "end" : "middle";
    const t = s.append("text").attr("x", x + (anchor === "start" ? 4 : anchor === "end" ? -4 : 0)).attr("y", y + 4 + sa * 8)
      .property("y0", y + 4 + sa * 8)
      .attr("text-anchor", anchor).attr("font-size", 13).attr("fill", INK)
      .attr("class", "axis").attr("tabindex", 0).attr("role", "button").attr("aria-pressed", "false")
      .attr("aria-label", `Colour the dots by ${name}`).datum({ k, j });
    t.append("tspan").attr("class", "aname").text(name + " ");
    return { el: t, a: t.append("tspan").attr("font-weight", 500).attr("fill", DARK[k]), b: t.append("tspan").attr("font-weight", 500).attr("fill", INK) };
  });
  const dl = d3.select(`article[data-k=${k}] .body`).append("dl");   // definitions sit to the right of the radar
  labels.forEach((name) => { dl.append("dt").text(name); dl.append("dd").text(DEFS[name] || ""); });
  radars[k] = { s, at, poly, poly2, txt, n, dl, score: d3.select(`article[data-k=${k}] .score`) };
});
// fit each radar's viewBox to its drawing with the widest possible labels ("0.00 · 0.00") and draw it at 1:1,
// so its 13px labels really are 13px. Extra 16px top and bottom leaves room for the baseline snapping.
function fitRadars() {
  KEYS.forEach((k) => {
    const { s, txt } = radars[k];
    txt.forEach((t) => { t.el.attr("y", t.el.property("y0")); t.a.text("0.00"); t.b.text(" · 0.00"); });
    const bb = s.node().getBBox(), h = Math.ceil((bb.height + 32) / GRID) * GRID, w = Math.ceil(bb.width + 16);
    s.attr("viewBox", `${bb.x - 8} ${bb.y - 16} ${w} ${h}`).attr("width", w).attr("height", h);
  });
}
function updateRadars(r1, r2) {
  const pts = (g, vals) => (vals ? vals.map((v, j) => g.at(j, RAD * v).join(",")).join(" ") : "");
  KEYS.forEach((k) => {
    const g = radars[k], a = r1 ? r1[k] : null, b = r2 ? r2[k] : null;
    g.poly.transition().duration(200).attr("points", pts(g, a));
    g.poly2.transition().duration(200).attr("points", pts(g, b));
    g.txt.forEach((t, j) => {
      t.a.text(a ? a[j].toFixed(2) : "–");
      t.b.text(b ? " · " + b[j].toFixed(2) : "");
    });
    g.score.text(a ? d3.mean(a).toFixed(2) + (b ? " · " + d3.mean(b).toFixed(2) : "") : "–");
  });
}

/* ---------- selection + compare ---------- */
const bCmp = document.getElementById("cmp"), bSwap = document.getElementById("swap"), bClr = document.getElementById("clear");
const panel = d3.select("#compare");
/* ---------- colour by a sub-score ---------- */
// The radar axis names are the buttons: clicking one colours the dots by that sub-score
// (k = group, j = axis, e.g. Shops = i, 0). Hue stays the dot's group colour; only the opacity
// follows the value (0-1 percentile). Clicking the active axis again, or Reset, goes back to the default.
let colourBy = null;
const OP_MIN = 0.06, OP_MAX = 1;
const metric = (d) => d[colourBy.k][colourBy.j];
const baseOpacity = (d) => (colourBy ? OP_MIN + (OP_MAX - OP_MIN) * metric(d) : 0.55);
const same = (a, b) => !!a && !!b && a.k === b.k && a.j === b.j;

const axisLabels = d3.selectAll("text.axis")
  .on("click", (_, m) => setColourBy(same(colourBy, m) ? null : m))
  .on("keydown", (event, m) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setColourBy(same(colourBy, m) ? null : m); }
  });
d3.select("#reset").on("click", () => setColourBy(null));

function setColourBy(m) {
  colourBy = m;
  axisLabels.classed("on", (d) => same(d, m)).classed("dim", (d) => !!m && !same(d, m))
    .attr("aria-pressed", (d) => same(d, m));
  // high values drawn last so they sit on top
  if (m) dots.sort((a, b) => d3.ascending(metric(a), metric(b)));
  // all dots take the colour of the radar the axis belongs to; grey when no axis is selected
  dots.attr("fill", m ? COLOR[m.k] : GREY);
  d3.select("#legend .ramp").style("background", m ? `linear-gradient(90deg, ${COLOR[m.k]}0f, ${COLOR[m.k]})` : null);
  d3.select("#legend").classed("active", !!m);
  d3.select("#legend .lname").text(m ? meta.axes[m.k][m.j] : "");
  d3.select("#legend .lname").style("color", m ? DARK[m.k] : null);
  render();
}

function render() {
  dots.attr("fill-opacity", (d) => (!sel.length ? baseOpacity(d) : sel.includes(d) ? 1 : baseOpacity(d) * 0.6));
  dots.filter((d) => sel.includes(d)).raise();
  markers.forEach((m, i) => {
    const r = sel[i];
    m.g.style("display", r ? null : "none");
    if (r) m.g.attr("transform", `translate(${r.x},${r.y})`);
    m.badge.style("display", cmpMode ? null : "none");
  });
  link.style("display", sel.length === 2 ? null : "none");
  if (sel.length === 2) link.attr("x1", sel[0].x).attr("y1", sel[0].y).attr("x2", sel[1].x).attr("y2", sel[1].y);

  d3.select("#hint").style("visibility", sel.length ? "hidden" : null)
    .text(cmpMode ? "Click two dots to compare them" : "Click a dot to fill the radars");
  updateRadars(sel[0], sel[1]);

  bCmp.classList.toggle("on", cmpMode);
  bCmp.setAttribute("aria-pressed", cmpMode);
  bCmp.textContent = cmpMode ? "Stop comparing" : "Compare two dots";
  bSwap.disabled = sel.length < 2;
  bClr.disabled = !sel.length;

  panel.style("display", cmpMode ? null : "none");
  if (cmpMode && sel.length < 2) {
    panel.html("").append("p").attr("class", "empty")
      .text(sel.length ? `Building #${sel[0].id} picked as 1. Click a second dot.` : "Click a dot to pick building 1, then another for building 2.");
  } else if (cmpMode) drawCompare();
  snapGrid();
}

function drawCompare() {
  const [a, b] = sel;
  const fmt = (v) => v.toFixed(2);
  const lines = KEYS.map((k, g) => ({ name: NAMES[k], k, a: a.g[g], b: b.g[g] }));
  panel.html("");
  const table = panel.append("table");
  const head = table.append("thead").append("tr");
  head.append("th");
  head.append("th").html('<span class="tag">1</span>').append("span").text(` #${a.id}`);
  head.append("th").html('<span class="tag t2">2</span>').append("span").text(` #${b.id}`);
  head.append("th").text("difference (2 − 1)");
  const body = table.append("tbody");
  lines.forEach((l) => {
    const d = l.b - l.a, tr = body.append("tr");
    tr.append("td").html(`<span class="dot" style="background:${COLOR[l.k]}"></span>`).append("span").text(l.name);
    tr.append("td").text(fmt(l.a));
    tr.append("td").text(fmt(l.b));
    tr.append("td").attr("class", d >= 0 ? "pos" : "neg").text((d >= 0 ? "+" : "−") + fmt(Math.abs(d)));
  });
}

function nearest(event) {
  const [mx, my] = d3.pointer(event, svg.node());
  const r = rows[delaunay.find(mx, my)];
  return r && Math.hypot(r.x - mx, r.y - my) < 16 ? r : null;
}
hit.on("pointermove", (event) => {
  const [mx, my] = d3.pointer(event, svg.node());
  moveLens(mx, my);
  hit.style("cursor", nearest(event) ? "pointer" : inTriangle(mx, my) ? "crosshair" : "default");
});
hit.on("pointerleave", () => lens.style("display", "none"));
hit.on("wheel", (event) => {
  event.preventDefault();
  power = Math.max(1.5, Math.min(6, power * (event.deltaY < 0 ? 1.12 : 1 / 1.12)));
  d3.select("#zout").text("×" + power.toFixed(1));
  const [mx, my] = d3.pointer(event, svg.node());
  moveLens(mx, my);
}, { passive: false });
hit.on("click", (event) => {
  const r = nearest(event);
  if (cmpMode) {
    if (!r) return;
    const i = sel.indexOf(r);
    if (i >= 0) sel.splice(i, 1);
    else { if (sel.length === 2) sel.shift(); sel.push(r); }
  } else {
    sel = !r || r === sel[0] ? [] : [r];
  }
  render();
});

bCmp.addEventListener("click", () => {
  cmpMode = !cmpMode;
  if (!cmpMode) sel = sel.slice(0, 1);   // leaving compare keeps building 1 open in the radars
  render();
});
bSwap.addEventListener("click", () => { sel.reverse(); render(); });
bClr.addEventListener("click", () => { sel = []; render(); });

/* ---------- baseline grid ---------- */
// Every text baseline on the page sits on a line of an 8px grid measured from the top of the page.
// CSS keeps every line-height, margin and fixed height a multiple of 8; this nudges each text block
// (translateY, so layout never moves) by the sub-line amount that puts its first baseline on a grid line.
// SVG text is snapped too: the ternary labels to the 8px grid, the radar labels to the 16px rows of the
// definitions beside them, so each label shares a baseline with a definition line.
const pageY = (el) => el.getBoundingClientRect().top + window.scrollY;
const probe = document.createElement("span");
probe.style.cssText = "display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline";
const snapped = new Set();

function snapHTML(root) {
  // the block that owns each run of text: the nearest ancestor that is not display:inline
  const owners = new Map();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t; (t = walk.nextNode());) {
    if (!t.nodeValue.trim() || t.parentElement.closest("svg, script, style")) continue;
    let e = t.parentElement;
    while (e !== root && getComputedStyle(e).display === "inline") e = e.parentElement;
    if (!owners.has(e)) owners.set(e, t);
  }
  snapped.forEach((e) => { e.style.transform = ""; });
  snapped.clear();
  const depth = (e) => { let d = 0; for (; e; e = e.parentElement) d++; return d; };
  [...owners.keys()].sort((a, b) => depth(a) - depth(b)).forEach((e) => {   // outer blocks first
    if (!e.getClientRects().length) return;
    const t = owners.get(e);
    t.parentNode.insertBefore(probe, t);
    const y = pageY(probe);
    probe.remove();
    const d = Math.round(y / GRID) * GRID - y;
    if (Math.abs(d) > 0.01) { e.style.transform = `translateY(${d.toFixed(2)}px)`; snapped.add(e); }
  });
}

// move SVG labels so their baselines land on anchor + n*step (page px), whatever the SVG's scale
function snapSVG(svgNode, nodes, anchor, step) {
  const vb = svgNode.viewBox.baseVal, top = pageY(svgNode), sc = svgNode.getBoundingClientRect().width / vb.width;
  nodes.forEach((n) => {
    const y = top + (n.y0 - vb.y) * sc;
    const target = anchor + Math.round((y - anchor) / step) * step;
    n.setAttribute("y", vb.y + (target - top) / sc);
  });
}

// pad a scaled SVG so its height is whole grid lines and everything under it stays on the grid
function padToGrid(el) {
  el.style.marginBottom = "0px";
  const h = el.getBoundingClientRect().height;
  el.style.marginBottom = `${(Math.ceil(h / GRID - 1e-6) * GRID - h).toFixed(2)}px`;
}

function snapGrid() {
  padToGrid(svg.node());
  KEYS.forEach((k) => padToGrid(radars[k].s.node()));
  snapHTML(document.querySelector("main"));
  snapSVG(svg.node(), ternLabels, 0, GRID);
  KEYS.forEach((k) => {
    const { s, txt, dl } = radars[k];
    // first definition line's baseline (already snapped) is the anchor; definition rows are 16px apart
    const dt = dl.select("dt").node(), t = dt.firstChild;
    dt.insertBefore(probe, t);
    const anchor = pageY(probe);
    probe.remove();
    snapSVG(s.node(), txt.map((x) => x.el.node()), anchor, GRID * 2);
  });
}

/* ---------- about tooltip ---------- */
// shows on hover or keyboard focus; a click (or tap) pins it open until the next click, a click elsewhere or Esc
const bInfo = document.getElementById("info"), infoWrap = bInfo.parentElement;
let infoPinned = false;
const showInfo = (open) => { infoWrap.classList.toggle("open", open); bInfo.classList.toggle("on", infoPinned); };
infoWrap.addEventListener("pointerenter", () => showInfo(true));
infoWrap.addEventListener("pointerleave", () => showInfo(infoPinned || document.activeElement === bInfo && bInfo.matches(":focus-visible")));
bInfo.addEventListener("focus", () => { if (bInfo.matches(":focus-visible")) showInfo(true); });
bInfo.addEventListener("blur", () => { if (!infoPinned) showInfo(false); });
bInfo.addEventListener("click", () => { infoPinned = !infoPinned; showInfo(infoPinned); });
document.addEventListener("click", (e) => { if (infoPinned && !infoWrap.contains(e.target)) { infoPinned = false; showInfo(false); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { infoPinned = false; showInfo(false); } });

fitRadars();
setColourBy(null);
document.fonts.ready.then(() => { fitRadars(); render(); });
let resizeRaf = 0;
window.addEventListener("resize", () => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(snapGrid); });
