// "Weighing on a rocking boat" figure on the opener (window.BM_CURSE, curse-data.js; built from the
// power-sim release runs, see the source field there). Left: share of kept edges that are not real,
// by how far the refit estimate sits above the floor (|alpha_hat| / tau). Right: bias of the refit
// among kept real edges, by true size (the winner's curse), +/- 2 MCSE.
(function () {
  const B = window.BM_CURSE;
  if (!B || typeof d3 === "undefined") return;
  const css = getComputedStyle(document.documentElement), C = k => css.getPropertyValue(k).trim();
  const COL = { 416: "#9fb3d1", 1000: "#1e407c" };
  const W = 760, H = 300, gap = 70, m = { l: 56, r: 16, t: 34, b: 54 };
  const pw = (W - gap - 2 * m.l - 2 * m.r) / 2 + m.l;      // inner panel width incl. left margin
  const svg = d3.select("#fig-curse").attr("viewBox", `0 0 ${W} ${H}`);
  const txt = (g, x, y, s, o = {}) => g.append("text").attr("x", x).attr("y", y).attr("font-size", o.size || 12)
    .attr("text-anchor", o.anchor || "middle").attr("fill", o.fill || C("--muted")).attr("font-weight", o.weight || 400).text(s);
  const yAxis = (g, y, f) => g.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5, f))
    .call(a => a.selectAll("text").attr("font-size", 11)).call(a => a.select(".domain").remove())
    .call(a => a.selectAll(".tick line").attr("x2", pw - m.l).attr("stroke", "#e6e1d6"));

  // ---- left: false share by distance above the floor
  const L = svg.append("g");
  const bins = B.by_est[0].bins.map(b => b.replace("-", "–") + "τ");
  const x0 = d3.scaleBand().domain(bins).range([m.l, pw]).padding(0.25);
  const x1 = d3.scaleBand().domain(B.by_est.map(d => d.K)).range([0, x0.bandwidth()]).padding(0.08);
  const yl = d3.scaleLinear().domain([0, 0.35]).range([H - m.b, m.t]);
  yAxis(L, yl, "~%");
  L.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x0).tickSize(0))
    .call(a => a.selectAll("text").attr("font-size", 11).attr("dy", "1em")).call(a => a.select(".domain").attr("stroke", "#b9b2a3"));
  B.by_est.forEach(d => L.append("g").selectAll("rect").data(d.false_share).join("rect")
    .attr("x", (_, i) => x0(bins[i]) + x1(d.K)).attr("width", x1.bandwidth())
    .attr("y", v => yl(v)).attr("height", v => yl(0) - yl(v)).attr("fill", COL[d.K]));
  txt(L, (m.l + pw) / 2, 18, "Kept edges that are not real", { fill: C("--psu-blue"), weight: 600, size: 13 });
  txt(L, (m.l + pw) / 2, H - 12, "refit estimate |α| as a multiple of the floor τ");

  // ---- right: winner's curse by true size
  const R = svg.append("g").attr("transform", `translate(${pw + gap - m.l},0)`);
  const mags = B.by_true[0].mag;
  const xr = d3.scalePoint().domain(mags).range([m.l + 20, pw - 20]);
  const lo = d3.min(B.by_true, d => d3.min(d.bias_kept.map((b, i) => b - 2 * (d.mcse[i] || 0))));
  const hi = d3.max(B.by_true, d => d3.max(d.bias_kept.map((b, i) => b + 2 * (d.mcse[i] || 0))));
  const yr = d3.scaleLinear().domain([Math.min(-0.1, lo), Math.max(0.3, hi)]).nice().range([H - m.b, m.t]);
  yAxis(R, yr, "+.2f");
  R.append("line").attr("x1", m.l).attr("x2", pw).attr("y1", yr(0)).attr("y2", yr(0)).attr("stroke", "#5a6272");
  R.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(xr).tickSize(0).tickFormat(v => "α = " + v))
    .call(a => a.selectAll("text").attr("font-size", 11).attr("dy", "1em")).call(a => a.select(".domain").remove());
  B.by_true.forEach((d, k) => {
    const off = (k - 0.5) * 8, pts = d.mag.map((v, i) => ({ x: xr(v) + off, b: d.bias_kept[i], s: d.mcse[i] || 0 }));
    R.append("path").attr("d", d3.line().x(p => p.x).y(p => yr(p.b))(pts)).attr("fill", "none").attr("stroke", COL[d.K]).attr("stroke-width", 2);
    R.append("g").selectAll("line").data(pts).join("line").attr("x1", p => p.x).attr("x2", p => p.x)
      .attr("y1", p => yr(p.b - 2 * p.s)).attr("y2", p => yr(p.b + 2 * p.s)).attr("stroke", COL[d.K]).attr("stroke-width", 1.5);
    R.append("g").selectAll("circle").data(pts).join("circle").attr("cx", p => p.x).attr("cy", p => yr(p.b)).attr("r", 4)
      .attr("fill", COL[d.K]).attr("stroke", "#fff");
  });
  txt(R, (m.l + pw) / 2, 18, "Size error for real edges that survive", { fill: C("--psu-blue"), weight: 600, size: 13 });
  txt(R, (m.l + pw) / 2, H - 12, "true coupling size");
  txt(R, pw - 4, yr(0) - 6, "no error", { anchor: "end", size: 11 });

  // legend
  const lg = svg.append("g").attr("transform", `translate(${W - 250},${m.t + 2})`);
  B.by_est.forEach((d, i) => {
    lg.append("rect").attr("x", i * 120).attr("y", 0).attr("width", 12).attr("height", 12).attr("fill", COL[d.K]);
    txt(lg, i * 120 + 17, 10, `${d.K.toLocaleString()} roll calls`, { anchor: "start", size: 11, fill: C("--text") });
  });
})();
