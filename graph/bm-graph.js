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
  // Operating point: EBIC exact gamma 0.5, refit, floor C = 1 (bm-data.js). Every other view lives in
  // hood/<unit>.json, fetched only when someone opens "Under the hood" and changes rule or estimate.
  // bottom-up: 1 net (rule, gamma) -> 2 scale (refit / lasso) -> 3 floor (on / off; refit only)
  const F = { g: "050", rule: "ex", scale: "refit", floor: true, thr: 0, pos: true, neg: true };
  const est = () => F.scale === "lasso" ? "lasso" : F.floor ? "floor" : "refit";
  const isOP = () => F.rule === "ex" && est() === "floor";
  // an array, not object keys: JS orders integer-like keys ("100") before the others
  const GS = ["000", "025", "050", "075", "100"];
  const GAM = { "000": "0", "025": "0.25", "050": "0.5", "075": "0.75", "100": "1" };
  const RULE_NAME = { ex: "EBIC (exact)", ap: "EBIC (approx.)", AIC: "AIC" };
  const EST_NAME = { floor: "refit + floor", refit: "refit, no floor", lasso: "lasso (shrunk)" };
  const ruleKey = () => F.rule === "AIC" ? "AIC" : `${F.rule}_${F.g}`;
  const hood = new Map();                    // unit id -> parsed hood json (or a pending promise)
  function getHood(u) {
    if (!hood.has(u.id)) hood.set(u.id, fetch(`hood/${encodeURIComponent(u.id)}.json`)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(j => (hood.set(u.id, j), j))
      .catch(err => { hood.delete(u.id); throw err; }));
    return hood.get(u.id);
  }
  // the edges of the current view: [{s, t, a}] plus the rule's summary, or null while loading
  function view(u) {
    if (isOP()) {
      const col = u.e["f" + F.g], gi = GS.indexOf(F.g), E = [];
      u.e.i.forEach((i, m) => { if (col[m] !== 0) E.push({ s: i, t: u.e.j[m], a: col[m] }); });
      return { E, sel: u.g.sel[gi], kept: u.g.kept[gi], tau: u.g.tau[gi], d: u.g.d[gi], boundary: false, refit_ok: true };
    }
    const h = hood.get(u.id);
    if (!h || h instanceof Promise) return null;
    const R = h.rules[ruleKey()], E = [];
    R.x.forEach((x, m) => {
      const a = est() === "lasso" ? R.l[m] : (est() === "refit" || R.k[m]) ? R.r[m] : 0;
      if (a !== 0) E.push({ s: h.i[x], t: h.j[x], a });
    });
    return { E, ...R };
  }
  let water = false, unlocked = false;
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
  const edgeCount = u => u.g.kept[GS.indexOf(F.g)];   // operating point at this gamma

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
  function relabelSessions() {   // operating-point edge counts follow gamma
    [...selSess.options].forEach(o => { const u = D.units.find(v => v.id === o.value); o.textContent = `${u.label}  (${edgeCount(u)} edges)`; });
  }
  selState.addEventListener("change", () => { fillChambers(selCh.value); fillSessions(); load(); });
  selCh.addEventListener("change", () => { fillSessions(); load(); });
  selSess.addEventListener("change", load);

  // ── filters ───────────────────────────────────────────────────────────────
  const segSet = (id, attr, v) => document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle("on", x.dataset[attr] === v));
  document.querySelectorAll("#seg-gamma button").forEach(b => b.addEventListener("click", () => {
    if (F.rule === "AIC") return;
    F.g = b.dataset.g; segSet("seg-gamma", "g", F.g); relabelSessions(); render();
  }));
  document.querySelectorAll("#seg-scale button").forEach(b => b.addEventListener("click", () => {
    F.scale = b.dataset.s; syncPipe(); render();
  }));
  document.querySelectorAll("#seg-floor button").forEach(b => b.addEventListener("click", () => {
    if (F.scale === "lasso") return; F.floor = b.dataset.f === "on"; syncPipe(); render();
  }));
  // the chain in the top bar and the drawer's buttons always show the current state
  function syncPipe() {
    segSet("seg-scale", "s", F.scale); segSet("seg-floor", "f", F.floor ? "on" : "off");
    $("seg-floor").classList.toggle("disabled", F.scale === "lasso");
    $("net-lab").textContent = F.rule === "AIC" ? "AIC" : F.rule === "ap" ? "EBIC (approx.) γ" : "EBIC γ";
    $("scale-lab").textContent = F.scale === "lasso" ? "lasso (shrunk)" : "refit";
    $("floor-lab").textContent = F.scale === "lasso" ? "n/a" : F.floor ? "C = 1" : "off";
    $("pipe-scale").classList.toggle("off-op", F.scale !== "refit");
    $("pipe-floor").classList.toggle("off-op", !(F.scale === "refit" && F.floor));
    $("net-lab").classList.toggle("off-op", F.rule !== "ex");
  }
  document.querySelectorAll("#seg-rule button").forEach(b => b.addEventListener("click", () => {
    if (b.disabled) return; F.rule = b.dataset.r; syncRule(); render();
  }));
  function syncRule() {
    segSet("seg-rule", "r", F.rule); segSet("seg-gamma", "g", F.g);
    $("seg-gamma").classList.toggle("disabled", F.rule === "AIC"); syncPipe();
  }
  $("hood-btn").addEventListener("click", () => {
    const open = $("hood").hidden; $("hood").hidden = !open;
    $("hood-btn").setAttribute("aria-expanded", open); $("hood-btn").innerHTML = "Under the hood " + (open ? "&#9652;" : "&#9662;");
    if (open) { getHood(unit).then(renderRules, () => {}); }
    applyForces(); if (!userZoomed) fit(0);
  });
  $("hood-reset").addEventListener("click", () => {
    Object.assign(F, { g: "050", rule: "ex", scale: "refit", floor: true }); syncRule(); relabelSessions(); render();
  });
  $("thr").addEventListener("input", e => { F.thr = +e.target.value; $("thr-val").textContent = F.thr.toFixed(2); render(); });
  $("chk-pos").addEventListener("change", e => { F.pos = e.target.checked; render(); });
  $("chk-neg").addEventListener("change", e => { F.neg = e.target.checked; render(); });

  // ── svg scaffolding + zoom ────────────────────────────────────────────────
  const svg = d3.select(svgEl);
  const root = svg.append("g");
  const gLinks = root.append("g"), gNodes = root.append("g"), gFish = root.append("g");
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

  let nodes = [], links = [], nodeSel = d3.select(null), linkSel = d3.select(null), fishSel = d3.select(null), amax = 1;

  function load() {
    unit = D.units.find(u => u.id === selSess.value);
    selected = null; userZoomed = false;
    history.replaceState(null, "", "#" + unit.id);
    if (!$("hood").hidden) getHood(unit).then(renderRules, () => {});
    render(true);
  }

  // ── build + draw the current view ─────────────────────────────────────────
  function render(fresh = false) {
    const u = unit;
    const V = view(u);
    if (!V) {                                // hood data not here yet: fetch, then draw
      emptyEl.style.display = "flex"; emptyEl.innerHTML = "Loading…";
      getHood(u).then(() => { if (unit === u) render(fresh); },
                      () => { emptyEl.innerHTML = "Could not load this view. Try again, or go back to the operating point."; });
      return;
    }
    // remember positions so filters don't reshuffle the layout
    const cache = posCache[u.id] || (posCache[u.id] = {});
    nodes.forEach(n => { cache[n.idx] = { x: n.x, y: n.y }; });

    const E = V.E.filter(e => Math.abs(e.a) >= F.thr && (e.a > 0 ? F.pos : F.neg));
    // per view; refit alphas are capped at WCAP (pairs that never split have unbounded refits)
    amax = Math.max(1e-9, ...V.E.map(e => Math.min(Math.abs(e.a), WCAP)));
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
    links = E.map(e => ({ source: e.s, target: e.t, a: e.a, under: est() === "refit" && Math.abs(e.a) < V.tau }));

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
    stock();
    if (selected && !nodes.find(n => n.idx === selected.idx)) selected = null;
    if (selected) selected = nodes.find(n => n.idx === selected.idx);
    highlight(selected); renderSelected(); renderStats(E, V); renderRules();

    $("graph-title").textContent = `${D.states[u.st]} ${u.ch} · ${u.label} · ${u.members} legislators · ${E.length} couplings` +
      (S.orphans ? "" : ` (${nodes.length} legislators shown)`);
    emptyEl.style.display = E.length ? "none" : "flex";
    emptyEl.innerHTML = E.length ? "" : `No couplings at this setting.<br>` +
      (V.E.length ? "Try a lower |α| threshold." : F.g !== "000" && F.rule !== "AIC" ? "Try a lower EBIC γ, or another session." : "Try another session.");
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

  // ── the lake (unlocked with the key from the article) ─────────────────────
  // No network: every coupling is one fish, swimming free, with its pair and alpha written on it.
  // Length grows with |alpha|. Swimmers are positive, pufferfish negative; the two halves carry the two
  // legislators' parties. Floor off: couplings under tau are undersized fish, drawn pale.
  // Picking a legislator gathers that legislator's fish into a school.
  const KEY = "FISH", still = matchMedia("(prefers-reduced-motion: reduce)");
  let fish = [], caught = null, base = 3;
  const has = (f, d) => f.p.idx === d.idx || f.q.idx === d.idx;
  const BODY = "M14,0.6 C10,-7.5 -4,-9 -12,0 C-4,9 10,8.5 14,0.6 Z", TAIL = "M-10.5,0 L-18,-6 Q-15,0 -18,6 Z";
  const FINS = "M4,-6 Q-1,-11 -6,-4.5 Z M2,6 Q-2,10 -4,5 Z";
  const SPIKES = d3.range(28).map(i => { const t = i * Math.PI / 14, m = i % 2 ? 9 : 12; return `${m * Math.cos(t)},${m * Math.sin(t)}`; }).join(" ");
  const defs = svg.append("defs");
  const half = (p, q) => {                   // tail half = p, head half = q
    const id = `half-${p}-${q}`;
    if (defs.select("#" + id).empty()) {
      const g = defs.append("linearGradient").attr("id", id);
      [[0.5, p], [0.5, q]].forEach(([o, c]) => g.append("stop").attr("offset", o).attr("stop-color", partyColor(c)));
    }
    return `url(#${id})`;
  };
  const pond = d3.forceSimulation([]).stop().velocityDecay(0.06).alphaDecay(0).force("swim", swim)
    .force("collide", d3.forceCollide(f => f.s * 11).strength(0.25)).on("tick", drawPond);

  function stock() {                         // fill the lake with the current view's couplings
    if (!water) { pond.stop(); fish = []; caught = null; fishSel = gFish.selectAll("g.fish").data([]).join("g"); return; }
    sim.stop();
    const w = wrap.clientWidth, h = wrap.clientHeight, old = new Map(fish.map(f => [f.key, f]));
    const at = new Map(nodes.map(n => [n.idx, n]));
    fish = links.map(l => {
      const p = at.get(l.source.idx ?? l.source), q = at.get(l.target.idx ?? l.target), key = p.idx + "-" + q.idx, o = old.get(key);
      const f = o || { key, x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, dir: Math.random() < 0.5 ? -1 : 1, face: 1, ph: Math.random() * 6.28 };
      return Object.assign(f, { p, q, a: l.a, under: l.under, f: S.linkThick * (0.5 + 0.9 * rel(l.a)) });
    });
    // one scale for the whole lake, so sizes compare within a view and the fish cover about a fifth of it
    base = Math.min(4, Math.sqrt(0.2 * w * h / Math.max(1, d3.sum(fish, f => 450 * f.f * f.f))));
    fish.forEach(f => { f.s = base * f.f; });
    if (caught) caught = fish.find(f => f.key === caught.key) || null;
    fishSel = gFish.selectAll("g.fish").data(fish, f => f.key + (f.a < 0 ? "n" : "p")).join(enter => {
      const g = enter.append("g"); g.each(function (f) {
        const b = d3.select(this).append("g").attr("class", "body");
        b.append("path").attr("class", "tail").attr("d", TAIL).attr("fill", f.a < 0 ? "var(--neg)" : partyColor(f.p.party));
        if (f.a < 0) { b.append("polygon").attr("points", SPIKES).attr("fill", "var(--neg)"); b.append("circle").attr("r", 9.2).attr("fill", half(f.p.party, f.q.party)); }
        else { b.append("path").attr("d", FINS).attr("fill", partyColor(f.p.party)); b.append("path").attr("d", BODY).attr("fill", half(f.p.party, f.q.party)); }
        b.append("circle").attr("class", "eye").attr("cx", f.a < 0 ? 4.5 : 11).attr("cy", f.a < 0 ? -5.6 : -1.2).attr("r", 1);
        const t = d3.select(this).append("g").attr("class", "tag");
        t.append("text").attr("class", "tp").text(f.p.name); t.append("text").attr("class", "tq").text(f.q.name);
        t.append("text").attr("class", "ta").attr("y", 4.6);
      }); return g; })
      .attr("class", f => "fish" + (f.under ? " under" : ""))
      .on("mouseenter mousemove", (ev, f) => {
        const b = wrap.getBoundingClientRect();
        tooltip.style.left = (ev.clientX - b.left) + "px"; tooltip.style.top = (ev.clientY - b.top) + "px";
        tooltip.innerHTML = `<b>${f.p.name} + ${f.q.name}</b> · α ${fmt(f.a, 3)} · OR ${fmtOR(f.a)}` + (f.under ? " · under the floor" : ""); tooltip.style.opacity = 1;
      })
      .on("mouseleave", () => { tooltip.style.opacity = 0; })
      .on("click", (ev, f) => { ev.stopPropagation(); const c = caught === f ? null : f; select(null); caught = c; highlight(null); renderSelected(); });
    fishSel.select(".ta").text(f => Math.abs(f.a) > WCAP ? (f.a < 0 ? "< −" : "> ") + WCAP : fmt(f.a));   // refits can be unbounded
    if (still.matches) { pond.nodes(fish).stop(); for (let i = 0; i < 200; i++) pond.tick(); drawPond(); }
    else pond.nodes(fish).alpha(1).restart();
  }
  // the lake can change size after it is stocked (phone layout, drawer, resize): spread the fish to match
  let lakeW = 0, lakeH = 0;
  new ResizeObserver(() => {
    const w = wrap.clientWidth, h = wrap.clientHeight, W0 = lakeW, H0 = lakeH;
    if (!w || !h || (w === W0 && h === H0)) return;
    lakeW = w; lakeH = h;
    if (!water) return;
    fish.forEach(f => {
      f.x = W0 > 50 ? f.x * w / W0 : Math.random() * w;
      f.y = H0 > 50 ? f.y * h / H0 : Math.random() * h;
    });
    stock();
  }).observe(wrap);
  function swim() {
    const w = wrap.clientWidth, h = wrap.clientHeight, t = still.matches ? 0 : performance.now() / 1000;
    if (!w || !h) return;                    // hidden for a moment: leave the fish where they are
    fish.forEach(f => {
      const mx = Math.min(w / 2, 18 * f.s), my = Math.min(h / 2, 11 * f.s);
      if (f.x < mx) f.dir = 1; else if (f.x > w - mx) f.dir = -1;
      const cruise = (f.a < 0 ? 0.25 : 0.7) * (0.7 + 0.3 * Math.sin(f.ph + t * 0.7));
      f.vx += 0.04 * (f.dir * cruise - f.vx);
      f.vy += 0.04 * (0.22 * Math.sin(f.ph * 3 + t * 0.5) - f.vy);
      if (f.y < my) f.vy += 0.03; else if (f.y > h - my) f.vy -= 0.03;
      if (selected && has(f, selected)) { f.vx += (w / 2 - f.x) * 0.0006; f.vy += (h / 2 - f.y) * 0.0006; if (Math.abs(f.x - w / 2) > w * 0.2) f.dir = f.x < w / 2 ? 1 : -1; }
      f.face += 0.12 * (f.dir - f.face);     // turning around
    });
  }
  function drawPond() {
    const w = wrap.clientWidth, h = wrap.clientHeight, t = still.matches ? 0 : performance.now() / 1000;
    if (!w || !h) return;                    // hidden for a moment: leave the fish where they are
    fishSel.each(function (f) {
      f.x = Math.max(0, Math.min(w, f.x)); f.y = Math.max(0, Math.min(h, f.y));
      const side = f.face < 0 ? -1 : 1, sx = side * Math.max(0.15, Math.abs(f.face)), [body, tag] = this.children;
      this.setAttribute("transform", `translate(${f.x},${f.y}) scale(${f.s}) rotate(${Math.max(-14, Math.min(14, f.vy * 18 * side))})`);
      body.setAttribute("transform", `scale(${sx},1)`);
      body.firstChild.setAttribute("transform", `translate(-10,0) scale(${0.85 + 0.2 * Math.sin(f.ph + t * 7)},1) translate(10,0)`);
      const x = 4.7;         // the writing never mirrors; each code stays on its own half
      tag.children[0].setAttribute("x", -x * side); tag.children[1].setAttribute("x", x * side);
      tag.style.opacity = Math.abs(f.face) > 0.5 ? 1 : 0;
    });
  }
  function renderCaught(box) {
    const f = caught; box.hidden = false;
    $("sel-title").textContent = `${f.p.name} + ${f.q.name}`;
    $("sel-sub").textContent = (f.a > 0 ? "Vote together more than predicted" : "Split more than predicted") + (f.under ? "; under the floor" : "") + ". Click a legislator to gather their fish.";
    $("sel-edges").innerHTML = [f.p, f.q].map(n => `<tr class="partner" data-idx="${n.idx}"><td><span class="dot" style="background:${partyColor(n.party)}"></span>${n.name}</td>` +
      `<td class="${f.a < 0 ? "neg-val" : ""}">${fmt(f.a, 3)}</td><td>${fmtOR(f.a)}</td></tr>`).join("");
    document.querySelectorAll("#sel-edges tr.partner").forEach(tr => tr.addEventListener("click", () => select(nodes.find(n => n.idx === +tr.dataset.idx))));
  }
  function setWater(on) {
    water = on; document.body.classList.toggle("water", on);
    try { localStorage.setItem("bm-water", on ? "1" : "0"); } catch (e) {}
    $("water-btn").textContent = on ? "Back to the network" : "Go to the lake";
    if (unit) { selected = caught = null; userZoomed = false; fit(0); render(); }
  }
  function tryKey(v) {
    if (v.trim().toUpperCase() !== KEY) return false;
    unlocked = true; $("key-box").hidden = true; $("water-btn").hidden = false;
    try { localStorage.setItem("bm-key", "1"); } catch (e) {}
    return true;
  }
  $("key-in").addEventListener("input", e => { if (tryKey(e.target.value)) setWater(true); });
  $("water-btn").addEventListener("click", () => setWater(!water));

  // ── fit to view ───────────────────────────────────────────────────────────
  function fit(ms = 400, soft = false) {
    if (water) { svg.interrupt().call(zoom.transform, d3.zoomIdentity); return; }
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
    fishSel.classed("dim", f => d ? !has(f, d) : caught ? f !== caught : false);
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
    selected = d; caught = null; nodeSel.classed("selected", n => d && n.idx === d.idx);
    highlight(d); renderSelected();
  }
  function renderSelected() {
    const box = $("side-selected");
    if (caught) { renderCaught(box); return; }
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

  function renderStats(E, V) {
    const u = unit;
    const pos = E.filter(e => e.a > 0).length, sameP = E.filter(e => u.n.party[e.s] === u.n.party[e.t]).length;
    const rule = F.rule === "AIC" ? "AIC" : `${RULE_NAME[F.rule]}, γ ${GAM[F.g]}`;
    const rows = [
      ["Session", u.session], ["Legislators", u.members], ["Floor roll calls", u.rc_floor],
      ["Contested roll calls used (K)", u.rc], ["Majority party", PARTY_NAME[u.maj] || u.maj],
      ["Ideal-point accuracy (LOO)", (100 * u.irt).toFixed(1) + "%"], ["Pairs ever seated together", u.pairs.toLocaleString()],
      ["View", `${rule} · ${EST_NAME[est()]}` + (isOP() && F.g === "050" ? " (operating point)" : "")],
      ["Selected by the rule", V.sel + (V.boundary ? " (past path end)" : "")],
      ["Kept by the floor", V.sel ? `${V.kept} · τ = ${V.tau.toFixed(2)}, d = ${V.d}` : "–"],
      ["Shown: positive / negative", `${pos} / ${E.length - pos}`],
      ["Shown: same party", E.length ? Math.round(100 * sameP / E.length) + "%" : "–"]];
    $("stats").innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("");
    $("hood-note").textContent = isOP() ? (F.g === "050" ? "Showing the operating point." :
      "Operating-point estimate at another γ: exploratory (the floor was calibrated at γ 0.5).") :
      `Showing ${rule}, ${EST_NAME[est()]}.` + (V.refit_ok ? "" : " The refit did not fully converge for this rule.");
  }

  // rule comparison table (drawer): one row per rule, from the hood file
  function renderRules() {
    if ($("hood").hidden) return;
    const h = hood.get(unit.id), T = $("rules-table");
    if (!h || h instanceof Promise) { T.innerHTML = `<tr><td class="muted">Loading…</td></tr>`; return; }
    const rows = [];
    ["ex", "ap"].forEach(r => GS.forEach(g => rows.push({ r, g, key: `${r}_${g}`, name: `${RULE_NAME[r]} γ ${GAM[g]}` })));
    rows.push({ r: "AIC", g: F.g, key: "AIC", name: "AIC" });
    T.innerHTML = `<thead><tr><th>Rule</th><th>Selected</th><th>Kept</th><th>τ</th><th>d</th></tr></thead><tbody>` +
      rows.map(x => { const R = h.rules[x.key], on = x.key === ruleKey() ? " on" : "";
        return `<tr class="rule-row${on}" data-r="${x.r}" data-g="${x.g}"><td>${x.name}${x.key === "ex_050" ? " ★" : ""}</td>` +
          `<td>${R.sel}${R.boundary ? "+" : ""}</td><td>${R.sel ? R.kept : "–"}</td><td>${R.sel ? R.tau.toFixed(2) : "–"}</td><td>${R.sel ? R.d : "–"}</td></tr>`; }).join("") +
      `<tr class="rule-row disabled"><td>CV (min / 1se)</td><td colspan="4" class="muted">coming soon</td></tr></tbody>`;
    T.querySelectorAll("tr.rule-row:not(.disabled)").forEach(tr => tr.addEventListener("click", () => {
      F.rule = tr.dataset.r; F.g = tr.dataset.g; syncRule(); relabelSessions(); render();
    }));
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
  // the article can link straight here with network.html?key=FISH; otherwise the key is remembered
  let had = null, was = null; try { had = localStorage.getItem("bm-key"); was = localStorage.getItem("bm-water"); } catch (e) {}
  const inUrl = tryKey(new URLSearchParams(location.search).get("key") || "");
  if (had && !unlocked) tryKey(KEY);
  if (inUrl || (unlocked && was === "1")) setWater(true);
  load();
  window.addEventListener("hashchange", () => {     // a pasted session link on an open page
    const u = D.units.find(v => "#" + v.id === decodeURIComponent(location.hash));
    if (u && u !== unit) { selState.value = u.st; fillChambers(u.ch); fillSessions(u.id); load(); }
  });
})();
