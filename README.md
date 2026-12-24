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

- `docs/` — the site served by GitHub Pages. Pages and data are encrypted; a passcode opens them.
- `graph/` — source for the network page.
- `app_real/` — the same results as a Shiny app (`app.R`, data in `data/*.rds`), for local use.
- `app/` — the original prototype on made-up placeholder data (not model results).
