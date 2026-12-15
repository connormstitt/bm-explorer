# bm-explorer

Interactive explorer for Boltzmann machine legislative dependence networks, estimated from
LegiScan roll calls: for each chamber-session, couplings between legislators beyond what a
one-dimensional ideology model predicts (leave-one-out IRT field, L1 pseudolikelihood, edges
selected by EBIC, then a detection floor: the selected edges are refit without the penalty and
kept only if |alpha| >= sqrt(d log p / K), d = largest degree; the default "0.5 + floor" view). Live site: https://connormstitt.github.io/bm-explorer/

**Work in progress.** Coverage so far: AK, AL, AR, AZ, CA, CO, CT, DE, FL state legislatures,
2010-2025 (both chambers). More states and Congress to follow.

Legislators are shown under random three-character codes drawn fresh in every session;
names, districts, seat numbers and LegiScan ids are not included.

- `docs/` — the site served by GitHub Pages: an interactive d3-force graph (`index.html`,
  `bm-graph.js`, `bm-graph.css`, data in `bm-data.js`). Plain static files, no server.
- `graph/` — source for `docs/`; `build_data.R` turns `app_real/data/` into `bm-data.js`.
- `app_real/` — the same results as a Shiny app (`app.R`, data in `data/*.rds`), for local use.
- `app/` — the original prototype on made-up placeholder data (not model results).

## Rebuild the site

```sh
Rscript graph/build_data.R                                       # app_real/data -> graph/bm-data.js
cp graph/{index.html,bm-graph.css,bm-graph.js,bm-data.js,d3.v7.min.js} docs/
```

Then commit and push. Preview locally with `python3 -m http.server -d docs` (or just open
`docs/index.html`). Link straight to a session with its id in the hash, e.g. `#AL_2011-2011_131_House`.

