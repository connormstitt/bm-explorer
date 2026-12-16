# bm-explorer

Interactive explorer for Boltzmann machine legislative dependence networks, estimated from
LegiScan roll calls: for each chamber-session, couplings between legislators beyond what a
one-dimensional ideology model predicts (leave-one-out IRT field, L1 pseudolikelihood). Edges are
selected by EBIC, refit without the penalty, and kept only if |alpha| >= tau = C sqrt(d log p / K)
(C = 1, d = largest degree): the "operating point". Live site: https://connormstitt.github.io/bm-explorer/

**Work in progress.** Coverage so far: AK, AL, AR, AZ, CA, CO, CT, DE, FL state legislatures,
2010-2025 (both chambers). More states and Congress to follow.

Legislators are shown under random three-character codes drawn fresh in every session;
names, districts, seat numbers and LegiScan ids are not included.

- `docs/` — the site served by GitHub Pages, plain static files:
  - `index.html` — opener: the model, estimation, and the pick / refit / floor steps on a worked
    example (`fish.js`, `fish-example.js`; math by KaTeX in `katex/`), with references.
  - `network.html` — the d3-force graph (`bm-graph.js`, `bm-graph.css`). `bm-data.js` holds the
    operating point at EBIC gamma 0-1; the "Under the hood" drawer fetches `hood/<session>.json`
    (every rule x lasso / refit / refit + floor) only when opened.
- `graph/` — source for `docs/`; `build_data.R` builds `bm-data.js`, `hood/` and `fish-example.js`
  from `app_real/data/` (pseudonymized legislators) and the all-rules fits.
- `app_real/` — the same results as a Shiny app (`app.R`, data in `data/*.rds`), for local use.
- `app/` — the original prototype on made-up placeholder data (not model results).

## Rebuild the site

```sh
Rscript graph/build_data.R      # app_real/data + fits -> graph/bm-data.js, graph/hood/, graph/fish-example.js
cp -r graph/{index.html,network.html,post.css,fish.js,fish-example.js,bm-graph.css,bm-graph.js,bm-data.js,d3.v7.min.js,katex,hood} docs/
```

Then commit and push. Preview locally with `python3 -m http.server -d docs` (the drawer needs a server). Link straight to a session with its id in the hash, e.g. `network.html#AL_2011-2011_131_House`
(old links to `index.html#...` redirect).

