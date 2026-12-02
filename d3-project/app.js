const COLOR = { n: "#1B7F5C", i: "#D9822B", c: "#3D5FC4" };
const DARK = { n: "#0F5239", i: "#9A5410", c: "#263F8A" };
const KEYS = ["n", "i", "c"];
const INK = "#1d2420", MUTED = "#3b443e";

const { meta, rows } = window.DATA;
rows.forEach((r) => {
  r.g = KEYS.map((k) => d3.mean(r[k]));          // group score = mean of its axes
  const t = d3.sum(r.g);
  r.s = r.g.map((v) => v / t);                    // composition shares
});
const meanS = [0, 1, 2].map((g) => d3.mean(rows, (r) => r.s[g]));
const devs = rows.flatMap((r) => r.s.map((v, g) => Math.abs(v - meanS[g]))).sort(d3.ascending);
const autoK = Math.max(1, Math.min(8, 0.5 / (d3.quantile(devs, 0.98) || 0.1)));

/* ---------- ternary ---------- */
const T = [340, 48.4], L = [40, 568], R = [640, 568];
const svg = d3.select("#tern");
const P = (a, b, c) => [a * T[0] + b * L[0] + c * R[0], a * T[1] + (b + c) * 568];

svg.append("polygon").attr("points", [T, L, R].map((p) => p.join(",")).join(" "))
  .attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1);
const grid = svg.append("g").attr("stroke", "#ebece7");
[0.2, 0.4, 0.6, 0.8].forEach((k) => {
  [[[k, 1 - k, 0], [k, 0, 1 - k]], [[1 - k, k, 0], [0, k, 1 - k]], [[1 - k, 0, k], [0, 1 - k, k]]].forEach(([a, b]) => {
    const p = P(...a), q = P(...b);
    grid.append("line").attr("x1", p[0]).attr("y1", p[1]).attr("x2", q[0]).attr("y2", q[1]);
  });
});
const label = (x, y, anchor, text) => svg.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor)
  .attr("font-size", 14).attr("font-weight", 500).attr("letter-spacing", 1.2).attr("fill", INK).text(text);
label(340, 28, "middle", "NATURE");
label(40, 612, "start", "INFRASTRUCTURE");
label(640, 612, "end", "COMFORT");

const dotG = svg.append("g");
const ring = svg.append("circle").attr("r", 8).attr("fill", "none").attr("stroke", INK).attr("stroke-width", 1.5).style("display", "none");
const hit = svg.append("rect").attr("width", 680).attr("height", 630).attr("fill", "transparent");

let delaunay;
function place(k) {
  rows.forEach((r) => {
    let p = r.s.map((v, g) => Math.max(0, 1 / 3 + k * (v - meanS[g])));
    const t = d3.sum(p);
    r.p = p.map((v) => v / t);
    [r.x, r.y] = P(...r.p);
    r.dom = r.p.indexOf(d3.max(r.p));
  });
  delaunay = d3.Delaunay.from(rows, (r) => r.x, (r) => r.y);
}

const dots = dotG.selectAll("circle").data(rows).join("circle")
  .attr("r", 3).attr("fill-opacity", 0.55);
function draw(animate) {
  const s = animate ? dots.transition().duration(450) : dots;
  s.attr("cx", (r) => r.x).attr("cy", (r) => r.y).attr("fill", (r) => COLOR[KEYS[r.dom]]);
  if (sel) ring.attr("cx", sel.x).attr("cy", sel.y);
}

/* ---------- radars ---------- */
const CX = 190, CY = 132, RAD = 78;
const radars = {};
KEYS.forEach((k) => {
  const labels = meta.axes[k], n = labels.length;
  const s = d3.select(`article[data-k=${k}] svg`);
  const ang = (j) => -Math.PI / 2 + (j * 2 * Math.PI) / n;
  const at = (j, rr) => [CX + rr * Math.cos(ang(j)), CY + rr * Math.sin(ang(j))];
  [0.5, 1].forEach((f) => s.append("polygon").attr("fill", "none").attr("stroke", f === 1 ? "#e4e6e1" : MUTED)
    .attr("stroke-width", 1).attr("stroke-dasharray", f === 1 ? null : "3 3")
    .attr("points", d3.range(n).map((j) => at(j, RAD * f).join(",")).join(" ")));
  d3.range(n).forEach((j) => { const p = at(j, RAD); s.append("line").attr("x1", CX).attr("y1", CY).attr("x2", p[0]).attr("y2", p[1]).attr("stroke", "#e4e6e1"); });
  const poly = s.append("polygon").attr("fill", COLOR[k]).attr("fill-opacity", 0.14).attr("stroke", COLOR[k])
    .attr("stroke-width", 1.75).attr("stroke-linejoin", "round");
  const txt = labels.map((name, j) => {
    const [x, y] = at(j, RAD + 12);
    const ca = (x - CX) / (RAD + 12), sa = (y - CY) / (RAD + 12);
    const anchor = ca > 0.2 ? "start" : ca < -0.2 ? "end" : "middle";
    const t = s.append("text").attr("x", x + (anchor === "start" ? 4 : anchor === "end" ? -4 : 0)).attr("y", y + 4 + sa * 8)
      .attr("text-anchor", anchor).attr("font-size", 11).attr("fill", INK).text(name + " ");
    return t.append("tspan").attr("font-weight", 500).attr("fill", DARK[k]);
  });
  radars[k] = { at, poly, txt, n, score: d3.select(`article[data-k=${k}] .score`) };
});
function updateRadars(r) {
  KEYS.forEach((k) => {
    const g = radars[k], vals = r[k];
    g.poly.transition().duration(200).attr("points", vals.map((v, j) => g.at(j, RAD * v).join(",")).join(" "));
    g.txt.forEach((t, j) => t.text(vals[j].toFixed(2)));
    g.score.text(d3.mean(vals).toFixed(2));
  });
}

/* ---------- interaction ---------- */
let sel = null;
function select(r) {
  sel = r;
  ring.style("display", null).attr("cx", r.x).attr("cy", r.y).attr("stroke", INK);
  dots.attr("fill-opacity", (d) => (d === r ? 1 : 0.4));
  d3.select("#hint").style("display", "none");
  d3.select("#cards").classed("hidden", false);
  updateRadars(r);
}
function clearSel() {
  sel = null;
  ring.style("display", "none");
  dots.attr("fill-opacity", 0.55);
  d3.select("#hint").style("display", null);
  d3.select("#cards").classed("hidden", true);
}
function nearest(event) {
  const [mx, my] = d3.pointer(event, svg.node());
  const r = rows[delaunay.find(mx, my)];
  return r && Math.hypot(r.x - mx, r.y - my) < 16 ? r : null;
}
hit.on("pointermove", (event) => hit.style("cursor", nearest(event) ? "pointer" : "default"));
hit.on("click", (event) => {
  const r = nearest(event);
  if (!r || r === sel) clearSel(); else select(r);
});

const slider = document.getElementById("k");
slider.value = autoK.toFixed(1);
slider.addEventListener("input", () => { place(+slider.value); draw(true); });
place(+slider.value);
draw(false);
