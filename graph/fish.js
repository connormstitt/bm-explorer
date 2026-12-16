// Worked example on the opener page: Alabama House 2011, EBIC 0.5. Three panels share one fixed
// layout (graph/build_data.R) so only the edges change: lasso sizes, refit sizes, kept vs thrown back.
// Bottom: lasso |alpha| vs refit |alpha| with the floor tau. Data: window.BM_FISH (fish-example.js).
(function () {
  const F = window.BM_FISH;
  if (!F || typeof d3 === "undefined") return;
  const css = getComputedStyle(document.documentElement);
  const C = k => css.getPropertyValue(k).trim();
  const PARTY = { D: C("--dem"), R: C("--rep") };
  const W = 300, H = 250, PAD = 12, CAP = 1.5;
  const nx = F.nodes.x.map(x => PAD + x * (W - 2 * PAD)), ny = F.nodes.y.map(y => PAD + y * (H - 2 * PAD));
  const E = F.edges.s.map((s, m) => ({ s, t: F.edges.t[m], l: F.edges.l[m], r: F.edges.r[m], k: F.edges.k[m] }));
  const width = a => 0.35 + 3.2 * Math.min(Math.abs(a), CAP) / CAP;

  function panel(id, size, style) {
    const svg = d3.select(id).attr("viewBox", `0 0 ${W} ${H}`);
    const order = E.slice().sort((a, b) => (style(a).back ? -1 : 0) - (style(b).back ? -1 : 0));
    svg.append("g").selectAll("line").data(order).join("line")
      .attr("x1", e => nx[e.s]).attr("y1", e => ny[e.s]).attr("x2", e => nx[e.t]).attr("y2", e => ny[e.t])
      .attr("stroke-linecap", "round")
      .each(function (e) {
        const st = style(e);
        d3.select(this).attr("stroke", st.color).attr("stroke-width", st.w ?? width(size(e)))
          .attr("stroke-dasharray", st.dash).attr("opacity", st.op ?? 1);
      });
    svg.append("g").selectAll("circle").data(F.nodes.party).join("circle")
      .attr("cx", (_, i) => nx[i]).attr("cy", (_, i) => ny[i]).attr("r", 3.4)
      .attr("fill", p => PARTY[p] || C("--other")).attr("stroke", "#fff").attr("stroke-width", 0.8);
  }
  const signed = a => a > 0 ? { color: C("--pos") } : { color: C("--neg"), dash: "4 3" };
  panel("#fig-net", e => e.l, e => signed(e.l));
  panel("#fig-scale", e => e.r, e => signed(e.r));
  panel("#fig-floor", e => e.r, e => e.k ? signed(e.r)
    : { color: C("--thrown"), dash: "1.5 3", w: 1.1, op: 0.9, back: true });

  // lasso vs refit
  const SW = 760, SH = 270, m = { l: 58, r: 20, t: 18, b: 44 };
  const svg = d3.select("#fig-scatter").attr("viewBox", `0 0 ${SW} ${SH}`);
  const xa = E.map(e => Math.abs(e.l)), ya = E.map(e => Math.abs(e.r));
  const x = d3.scaleLog().domain([d3.min(xa) * 0.8, d3.max(xa) * 1.2]).range([m.l, SW - m.r]);
  const y = d3.scaleLog().domain([d3.min(ya) * 0.8, Math.max(d3.max(ya), 1) * 1.2]).range([SH - m.b, m.t]);
  const fmt = d3.format("~g");
  svg.append("g").attr("transform", `translate(0,${SH - m.b})`).call(d3.axisBottom(x).ticks(6, fmt))
    .call(g => g.selectAll("text").attr("font-size", 11));
  svg.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6, fmt))
    .call(g => g.selectAll("text").attr("font-size", 11));
  svg.append("text").attr("x", (m.l + SW - m.r) / 2).attr("y", SH - 8).attr("text-anchor", "middle")
    .attr("font-size", 12).attr("fill", C("--muted")).text("|α| from the lasso (the net: shrunk)");
  svg.append("text").attr("transform", `translate(16,${(m.t + SH - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle")
    .attr("font-size", 12).attr("fill", C("--muted")).text("|α| after refit (the scale)");
  // y = x: what the lasso reported (label low on the diagonal, where there are no points)
  const lo = Math.max(x.domain()[0], y.domain()[0]), hi = Math.min(x.domain()[1], y.domain()[1]);
  svg.append("line").attr("x1", x(lo)).attr("y1", y(lo)).attr("x2", x(hi)).attr("y2", y(hi))
    .attr("stroke", "#c5cbd6").attr("stroke-dasharray", "2 3");
  const lab = Math.sqrt(lo * Math.sqrt(lo * hi));
  svg.append("text").attr("x", x(lab) + 6).attr("y", y(lab) + 14).attr("font-size", 11)
    .attr("fill", "#8a93a3").text("refit = lasso");
  // the floor (labels at the left edge, where the points are sparse)
  svg.append("line").attr("x1", m.l).attr("x2", SW - m.r).attr("y1", y(F.tau)).attr("y2", y(F.tau))
    .attr("stroke", C("--psu-blue")).attr("stroke-dasharray", "6 4").attr("stroke-width", 1.5);
  svg.append("text").attr("x", m.l + 34).attr("y", y(F.tau) - 18).attr("font-size", 12).attr("fill", C("--psu-blue"))
    .text(`floor τ = ${F.tau.toFixed(2)}: kept above`);
  svg.append("text").attr("x", m.l + 34).attr("y", y(F.tau) + 34).attr("font-size", 12).attr("fill", C("--psu-blue"))
    .text("thrown back below");
  svg.append("g").selectAll("circle").data(E).join("circle")
    .attr("cx", e => x(Math.abs(e.l))).attr("cy", e => y(Math.abs(e.r))).attr("r", 3.6)
    .attr("fill", e => !e.k ? C("--thrown") : e.r > 0 ? C("--pos") : C("--neg"))
    .attr("stroke", "#fff").attr("stroke-width", 0.6);
})();
