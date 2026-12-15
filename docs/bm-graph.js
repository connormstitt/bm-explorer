// Legislative dependence networks: interactive d3-force view of Boltzmann machine couplings.
// Same interaction model as the 한국어 vault graph: drag nodes, wheel zoom, drag to pan,
// zoom buttons, gear panel for forces and display. Data: window.BM_DATA (bm-data.js).
(function () {
  const D = window.BM_DATA;
  if (!D || typeof d3 === "undefined") return;
  const $ = id => document.getElementById(id);
  const wrap = $("graph-wrap"), svgEl = $("graph-svg"), tooltip = $("graph-tooltip"), emptyEl = $("graph-empty");

  // ── settings ──────────────────────────────────────────────────────────────
  const DEFAULTS = { orphans: false, colorBy: "party", labels: "zoom", nodeSize: 1, linkThick: 1,
                     repel: 12, linkDist: 60, center: 0.4 };
  const S = { ...DEFAULTS };
  const F = { gamma: "fl", thr: 0, pos: true, neg: true };   // fl = gamma 0.5 + detection floor (refit alpha)
  let unit = null, selected = null, userZoomed = false;
  const posCache = {};                       // unit id -> {index: {x, y}}

  const PARTY = { D: "#3B6FB6", R: "#C8463D" };
  const PARTY_NAME = { D: "Democrat", R: "Republican", I: "Independent" };
  const partyColor = p => PARTY[p] || "#8C8C8C";
  const ideoColor = x => d3.interpolateRdBu(Math.max(0, Math.min(1, 0.5 - x / 5)));   // + (right) = red
  const WCAP = 1.5;
  // |alpha| relative to the session maximum, in [0, 1]. Refit alphas can be unbounded (pairs that
  // never split), so cap before dividing: uncapped, link distance went negative and strength > 1.
  const rel = a => Math.min(1, Math.min(Math.abs(a), WCAP) / amax);
  const fmtOR = a => { const o = Math.exp(4 * a); return o > 1000 ? "> 1,000" : o < 0.001 ? "< 0.001" : o.toFixed(2); };
  const fmt = (x, d = 2) => (x >= 0 ? "" : "−") + Math.abs(x).toFixed(d);

  // ── selects ───────────────────────────────────────────────────────────────
  const selState = $("sel-state"), selCh = $("sel-chamber"), selSess = $("sel-session");
  const byState = d3.group(D.units, u => u.st);
  const stateCodes = [...byState.keys()].sort((a, b) => (a === "US") - (b === "US") || D.states[a].localeCompare(D.states[b]));
  selState.innerHTML = stateCodes.map(s => `<option value="${s}">${D.states[s]}</option>`).join("");
  const edgeCount = u => u.e.i.reduce((a, _, k) => a + (u.e[F.gamma][k] !== 0), 0);

  function fillChambers(prefer) {
    const chs = [...new Set(byState.get(selState.value).map(u => u.ch))].sort();
    selCh.innerHTML = chs.map(c => `<option>${c}</option>`).join("");
    selCh.value = chs.includes(prefer) ? prefer : (chs.includes("House") ? "House" : chs[0]);
  }
  function fillSessions(preferId) {
    const us = byState.get(selState.value).filter(u => u.ch === selCh.value).sort((a, b) => b.yr - a.yr);
    selSess.innerHTML = us.map(u => `<option value="${u.id}">${u.label}  (${edgeCount(u)} edges)</option>`).join("");
    const keep = us.find(u => u.id === preferId) || us.find(u => edgeCount(u) > 0) || us[0];
    selSess.value = keep.id;
  }
  function relabelSessions() {   // edge counts follow gamma
    [...selSess.options].forEach(o => { const u = D.units.find(v => v.id === o.value); o.textContent = `${u.label}  (${edgeCount(u)} edges)`; });
  }
  selState.addEventListener("change", () => { fillChambers(selCh.value); fillSessions(); load(); });
  selCh.addEventListener("change", () => { fillSessions(); load(); });
  selSess.addEventListener("change", load);

  // ── filters ───────────────────────────────────────────────────────────────
  document.querySelectorAll("#seg-gamma button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("#seg-gamma button").forEach(x => x.classList.toggle("on", x === b));
    F.gamma = b.dataset.g; relabelSessions(); render();
  }));
  $("thr").addEventListener("input", e => { F.thr = +e.target.value; $("thr-val").textContent = F.thr.toFixed(2); render(); });
  $("chk-pos").addEventListener("change", e => { F.pos = e.target.checked; render(); });
  $("chk-neg").addEventListener("change", e => { F.neg = e.target.checked; render(); });

  // ── svg scaffolding + zoom ────────────────────────────────────────────────
  const svg = d3.select(svgEl);
  const root = svg.append("g");
  const gLinks = root.append("g"), gNodes = root.append("g");
  let k = 1;
  const zoom = d3.zoom().scaleExtent([0.05, 12]).on("zoom", ev => {
    root.attr("transform", ev.transform); k = ev.transform.k;
    if (ev.sourceEvent) userZoomed = true;
    syncLabels();
  });
  svg.call(zoom).on("dblclick.zoom", null);
  svg.on("click", ev => { if (ev.target === svgEl) select(null); });

  const sim = d3.forceSimulation()
    .force("link", d3.forceLink().id(d => d.idx))
    .force("charge", d3.forceManyBody())
    .force("x", d3.forceX()).force("y", d3.forceY())
    .force("collide", d3.forceCollide())
    .velocityDecay(0.4).alphaMin(0.003).alphaDecay(0.028)
    .on("tick", tick)
    .on("end", () => { if (!userZoomed) fit(600); });

  let nodes = [], links = [], nodeSel = d3.select(null), linkSel = d3.select(null), amax = 1;

  function load() {
    unit = D.units.find(u => u.id === selSess.value);
    selected = null; userZoomed = false;
    history.replaceState(null, "", "#" + unit.id);
    render(true);
  }

  // ── build + draw the current view ─────────────────────────────────────────
  function render(fresh = false) {
    const u = unit, g = F.gamma;
    // remember positions so filters don't reshuffle the layout
    const cache = posCache[u.id] || (posCache[u.id] = {});
    nodes.forEach(n => { cache[n.idx] = { x: n.x, y: n.y }; });

    const E = [];
    u.e.i.forEach((i, m) => {
      const a = u.e[g][m];
      if (a === 0 || Math.abs(a) < F.thr || (a > 0 && !F.pos) || (a < 0 && !F.neg)) return;
      E.push({ s: i, t: u.e.j[m], a });
    });
    // fixed per session; refit alphas are capped at WCAP (pairs that never split have unbounded refits)
    amax = Math.max(1e-9, ...u.e.a025.map(Math.abs), ...u.e.fl.map(a => Math.min(Math.abs(a), WCAP)));
    const deg = new Array(u.n.name.length).fill(0);
    E.forEach(e => { deg[e.s]++; deg[e.t]++; });
    const keep = u.n.name.map((_, i) => S.orphans || deg[i] > 0);

    const w = wrap.clientWidth, h = wrap.clientHeight;
    nodes = [];
    u.n.name.forEach((name, i) => {
      if (!keep[i]) return;
      const c = cache[i];
      nodes.push({ idx: i, name, party: u.n.party[i], ideal: u.n.ideal[i], deg: deg[i],
                   x: c ? c.x : w / 2 + (Math.random() - 0.5) * w * 0.5,
                   y: c ? c.y : h / 2 + (Math.random() - 0.5) * h * 0.5 });
    });
    links = E.map(e => ({ source: e.s, target: e.t, a: e.a }));

    linkSel = gLinks.selectAll("line").data(links, d => d.source + "-" + d.target)
      .join("line").attr("class", "link");
    nodeSel = gNodes.selectAll("g.node").data(nodes, d => d.idx)
      .join(enter => {
        const gN = enter.append("g").attr("class", "node");
        gN.append("circle"); gN.append("text").attr("text-anchor", "middle");
        return gN;
      });
    nodeSel.call(d3.drag().clickDistance(4)
      .on("start", (ev, d) => { if (!ev.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (ev, d) => { d.fx = ev.x; d.fy = ev.y; })
      .on("end", (ev, d) => { if (!ev.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));
    nodeSel.on("mouseenter", (ev, d) => { showTip(ev, d); highlight(d); })
      .on("mousemove", (ev, d) => showTip(ev, d))
      .on("mouseleave", () => { tooltip.style.opacity = 0; highlight(selected); })
      .on("click", (ev, d) => { ev.stopPropagation(); select(d.idx === (selected && selected.idx) ? null : d); });

    styleAll();
    sim.nodes(nodes);
    sim.force("link").links(links);
    applyForces();
    sim.alpha(fresh ? 1 : 0.5).restart();
    if (selected && !nodes.find(n => n.idx === selected.idx)) selected = null;
    if (selected) selected = nodes.find(n => n.idx === selected.idx);
    highlight(selected); renderSelected(); renderStats(E);

    $("graph-title").textContent = `${D.states[u.st]} ${u.ch} · ${u.label} · ${u.members} legislators · ${E.length} couplings` +
      (S.orphans ? "" : ` (${nodes.length} legislators shown)`);
    emptyEl.style.display = E.length ? "none" : "flex";
    emptyEl.innerHTML = E.length ? "" : `No couplings at this setting.<br>` +
      (F.gamma !== "a025" ? "Try EBIC γ = 0.25, " : "Try ") + `a lower |α| threshold, or another session.`;
    if (fresh) fit(0);
  }

  function styleAll() {
    linkSel.style("stroke", d => d.a > 0 ? "var(--pos)" : "var(--neg)")
      .attr("stroke-dasharray", d => d.a < 0 ? "5 4" : null)
      .attr("stroke-width", d => S.linkThick * (1 + 4 * rel(d.a)));
    nodeSel.select("circle").attr("r", radius)
      .attr("fill", d => S.colorBy === "party" ? partyColor(d.party) : ideoColor(d.ideal));
    nodeSel.select("text").text(d => d.name).attr("y", d => radius(d) + 11);
    nodeSel.classed("selected", d => selected && d.idx === selected.idx);
    sim.force("collide").radius(d => radius(d) + 2);
    syncLabels();
  }
  const radius = d => S.nodeSize * (4 + 1.8 * Math.sqrt(d.deg));
  function syncLabels() {
    nodeSel.select("text").style("display", d =>
      S.labels === "always" || (S.labels === "zoom" && (k > 1.3 || (selected && (d.idx === selected.idx || isNbr(d))))) ? null : "none");
  }
  function applyForces() {
    sim.force("link")
      .distance(d => S.linkDist * (d.a < 0 ? 2.2 : 1.5 - rel(d.a)))
      .strength(d => d.a < 0 ? 0.12 : 0.15 + 0.85 * rel(d.a));
    sim.force("charge").strength(-S.repel * 10);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    sim.force("x").x(w / 2).strength(S.center * 0.12);
    sim.force("y").y(h / 2).strength(S.center * 0.12);
  }
  function tick() {
    linkSel.attr("x1", d => d.source.x).attr("y1", d => d.source.y)
      .attr("x2", d => d.target.x).attr("y2", d => d.target.y);
    nodeSel.attr("transform", d => `translate(${d.x},${d.y})`);
    if (!userZoomed && sim.alpha() > 0.05) fit(0, true);
  }

  // ── fit to view ───────────────────────────────────────────────────────────
  function fit(ms = 400, soft = false) {
    if (!nodes.length) return;
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    const x0 = d3.min(xs), x1 = d3.max(xs), y0 = d3.min(ys), y1 = d3.max(ys);
    const w = wrap.clientWidth, h = wrap.clientHeight, pad = 40;
    const s = Math.min(4, Math.min((w - 2 * pad) / Math.max(x1 - x0, 1), (h - 2 * pad) / Math.max(y1 - y0, 1)));
    const t = d3.zoomIdentity.translate(w / 2 - s * (x0 + x1) / 2, h / 2 - s * (y0 + y1) / 2).scale(s);
    if (soft) {   // ease toward the target while the layout settles
      const c = d3.zoomTransform(svgEl), l = 0.12;
      svg.call(zoom.transform, d3.zoomIdentity.translate(c.x + (t.x - c.x) * l, c.y + (t.y - c.y) * l).scale(c.k + (t.k - c.k) * l));
    } else (ms ? svg.transition().duration(ms) : svg).call(zoom.transform, t);
  }

  // ── hover / select ────────────────────────────────────────────────────────
  let nbrs = new Set();
  const isNbr = d => nbrs.has(d.idx);
  function highlight(d) {
    nbrs = new Set();
    if (!d) { nodeSel.classed("dim", false); linkSel.classed("dim", false); syncLabels(); return; }
    links.forEach(l => { if (l.source.idx === d.idx) nbrs.add(l.target.idx); if (l.target.idx === d.idx) nbrs.add(l.source.idx); });
    nodeSel.classed("dim", n => n.idx !== d.idx && !nbrs.has(n.idx));
    linkSel.classed("dim", l => l.source.idx !== d.idx && l.target.idx !== d.idx);
    syncLabels();
  }
  function showTip(ev, d) {
    const r = wrap.getBoundingClientRect();
    tooltip.style.left = (ev.clientX - r.left) + "px"; tooltip.style.top = (ev.clientY - r.top) + "px";
    tooltip.innerHTML = `<b>${d.name}</b> · ${PARTY_NAME[d.party] || d.party} · ideal point ${fmt(d.ideal)} · ${d.deg} coupling${d.deg === 1 ? "" : "s"}`;
    tooltip.style.opacity = 1;
  }
  function select(d) {
    selected = d; nodeSel.classed("selected", n => d && n.idx === d.idx);
    highlight(d); renderSelected();
  }
  function renderSelected() {
    const box = $("side-selected");
    if (!selected) { box.hidden = true; return; }
    box.hidden = false;
    const d = selected;
    $("sel-title").textContent = d.name;
    $("sel-sub").textContent = `${PARTY_NAME[d.party] || d.party} · ideal point ${fmt(d.ideal)} · ${d.deg} coupling${d.deg === 1 ? "" : "s"}`;
    const rows = links.filter(l => l.source.idx === d.idx || l.target.idx === d.idx)
      .map(l => ({ p: l.source.idx === d.idx ? l.target : l.source, a: l.a }))
      .sort((x, y) => Math.abs(y.a) - Math.abs(x.a));
    $("sel-edges").innerHTML = rows.length ? rows.map(r =>
      `<tr class="partner" data-idx="${r.p.idx}"><td><span class="dot" style="background:${partyColor(r.p.party)}"></span>${r.p.name}</td>` +
      `<td class="${r.a < 0 ? "neg-val" : ""}">${fmt(r.a, 3)}</td><td>${fmtOR(r.a)}</td></tr>`).join("")
      : `<tr><td colspan="3" class="muted">No couplings at this setting.</td></tr>`;
    document.querySelectorAll("#sel-edges tr.partner").forEach(tr =>
      tr.addEventListener("click", () => select(nodes.find(n => n.idx === +tr.dataset.idx))));
  }
  $("sel-clear").addEventListener("click", () => select(null));

  function renderStats(E) {
    const u = unit, cnt = key => u.e[key].filter(a => a !== 0).length;
    const pos = E.filter(e => e.a > 0).length, sameP = E.filter(e => u.n.party[e.s] === u.n.party[e.t]).length;
    const rows = [
      ["Session", u.session], ["Legislators", u.members], ["Floor roll calls", u.rc_floor],
      ["Contested roll calls used", u.rc], ["Majority party", PARTY_NAME[u.maj] || u.maj],
      ["Ideal-point accuracy (LOO)", (100 * u.irt).toFixed(1) + "%"], ["Pairs ever seated together", u.pairs.toLocaleString()],
      ["Couplings at γ 0.25 / 0.5 / 1", `${cnt("a025")} / ${cnt("a050")} / ${cnt("a100")}`],
      ["Kept by the floor (γ 0.5)", `${cnt("fl")} of ${cnt("a050")}` + (cnt("a050") ? ` · τ = ${u.tau.toFixed(2)}, d = ${u.d}` : "")],
      ["Shown: positive / negative", `${pos} / ${E.length - pos}`],
      ["Shown: same party", E.length ? Math.round(100 * sameP / E.length) + "%" : "–"]];
    $("stats").innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("");
  }

  // ── zoom buttons + settings panel ─────────────────────────────────────────
  const zb = document.createElement("div"); zb.className = "zoom-btns";
  zb.innerHTML = `<button data-z="in" title="Zoom in">+</button><button data-z="out" title="Zoom out">−</button><button data-z="fit" title="Fit">⤢</button>`;
  wrap.appendChild(zb);
  zb.addEventListener("click", e => {
    const z = e.target.dataset.z; if (!z) return;
    if (z === "fit") { userZoomed = false; fit(400); } else { userZoomed = true; svg.transition().duration(250).call(zoom.scaleBy, z === "in" ? 1.4 : 1 / 1.4); }
  });
  zb.addEventListener("mousedown", e => e.stopPropagation());

  const gear = document.createElement("button"); gear.className = "graph-gear"; gear.textContent = "⚙"; gear.title = "Graph settings";
  wrap.appendChild(gear);
  const panel = document.createElement("div"); panel.className = "graph-settings"; panel.style.display = "none";
  panel.innerHTML = `
    <h3>Display</h3>
    <label class="gs-toggle">Show unconnected legislators <input type="checkbox" id="gs-orphans"></label>
    <label class="gs-toggle">Color by <select id="gs-color"><option value="party">party</option><option value="ideal">ideal point</option></select></label>
    <label class="gs-toggle">Labels <select id="gs-labels"><option value="zoom">on zoom / selection</option><option value="always">always</option><option value="never">never</option></select></label>
    <label class="gs-row">Node size<input type="range" id="gs-nodesize" min="0.4" max="3" step="0.1"></label>
    <label class="gs-row">Link thickness<input type="range" id="gs-linkthick" min="0.3" max="3" step="0.1"></label>
    <h3>Forces</h3>
    <label class="gs-row">Center force<input type="range" id="gs-center" min="0" max="1" step="0.05"></label>
    <label class="gs-row">Repel force<input type="range" id="gs-repel" min="0" max="30" step="0.5"></label>
    <label class="gs-row">Link distance<input type="range" id="gs-linkdist" min="10" max="200" step="5"></label>
    <div class="gs-btns"><button id="gs-animate">Animate</button><button id="gs-reset">Reset</button></div>`;
  wrap.appendChild(panel);
  ["mousedown", "wheel", "click", "touchstart"].forEach(t => panel.addEventListener(t, e => e.stopPropagation()));
  gear.addEventListener("click", e => { e.stopPropagation(); panel.style.display = panel.style.display === "none" ? "" : "none"; });
  const P = id => panel.querySelector(id);
  function syncPanel() {
    P("#gs-orphans").checked = S.orphans; P("#gs-color").value = S.colorBy; P("#gs-labels").value = S.labels;
    P("#gs-nodesize").value = S.nodeSize; P("#gs-linkthick").value = S.linkThick;
    P("#gs-center").value = S.center; P("#gs-repel").value = S.repel; P("#gs-linkdist").value = S.linkDist;
  }
  syncPanel();
  P("#gs-orphans").addEventListener("change", e => { S.orphans = e.target.checked; userZoomed = false; render(); });
  P("#gs-color").addEventListener("change", e => { S.colorBy = e.target.value; styleAll(); });
  P("#gs-labels").addEventListener("change", e => { S.labels = e.target.value; syncLabels(); });
  P("#gs-nodesize").addEventListener("input", e => { S.nodeSize = +e.target.value; styleAll(); sim.alpha(0.3).restart(); });
  P("#gs-linkthick").addEventListener("input", e => { S.linkThick = +e.target.value; styleAll(); });
  const reforce = () => { applyForces(); sim.alpha(0.5).restart(); };
  P("#gs-center").addEventListener("input", e => { S.center = +e.target.value; reforce(); });
  P("#gs-repel").addEventListener("input", e => { S.repel = +e.target.value; reforce(); });
  P("#gs-linkdist").addEventListener("input", e => { S.linkDist = +e.target.value; reforce(); });
  P("#gs-animate").addEventListener("click", () => { userZoomed = false; sim.alpha(1).restart(); });
  P("#gs-reset").addEventListener("click", () => { Object.assign(S, DEFAULTS); syncPanel(); userZoomed = false; render(); });

  window.addEventListener("resize", () => { applyForces(); if (!userZoomed) fit(0); });

  // ── go: open the session in the URL hash, else the first state's latest session with edges ──
  const fromHash = D.units.find(u => "#" + u.id === decodeURIComponent(location.hash));
  if (fromHash) { selState.value = fromHash.st; fillChambers(fromHash.ch); fillSessions(fromHash.id); }
  else { fillChambers(); fillSessions(); }
  load();
})();
