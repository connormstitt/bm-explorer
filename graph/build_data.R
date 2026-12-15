# build_data.R : app_real/data/*.rds -> graph/bm-data.js (window.BM_DATA) for the D3 page.
# Usage (from the repo root):  Rscript graph/build_data.R
# Legislators are already pseudonymized by pipeline/04_app_data.R: random 3-character codes
# per session (no names, districts, seat numbers or ids).
# Compact layout: per unit, parallel arrays for nodes and edges.

suppressMessages(library(jsonlite))
units <- readRDS("app_real/data/units.rds")
leg   <- readRDS("app_real/data/legislators.rds")
edg   <- readRDS("app_real/data/edges.rds")
stopifnot(!any(c("district", "people_id") %in% names(leg)), all(grepl("^[A-Z][A-Z2-9]{2}$", leg$name)))

label <- ifelse(units$year_start == units$year_end, as.character(units$year_start),
                paste0(units$year_start, "–", units$year_end))
label <- ifelse(units$state == "US", sub(" Congress", "", units$session_name), label)

out <- lapply(seq_len(nrow(units)), function(k) {
  u <- units[k, ]
  l <- leg[leg$unit == u$unit, ]; l <- l[order(l$id), ]
  e <- edg[edg$unit == u$unit, ]
  list(id = u$unit, st = u$state, ch = u$chamber, label = label[k], session = u$session_name,
       yr = u$year_start, members = u$members, rc_floor = u$rc_floor, rc = u$rc_kept,
       irt = u$irt_accuracy, pairs = u$pairs, maj = u$majority, tau = u$floor_tau, d = u$floor_d,
       # I(): keep length-1 vectors as JSON arrays (auto_unbox would turn a 1-edge session into scalars)
       n = list(name = I(l$name), party = I(l$party), ideal = I(l$ideal)),
       e = list(i = I(e$i - 1L), j = I(e$j - 1L), a025 = I(round(e$a025, 4)), a050 = I(round(e$a050, 4)),
                a100 = I(round(e$a100, 4)), fl = I(round(e$fl, 4))))
})
states <- c(setNames(state.name, state.abb), US = "US Congress")
js <- paste0("window.BM_DATA = ", toJSON(list(generated = format(Sys.time(), "%Y-%m-%d"),
                                              states = as.list(states[unique(units$state)]),
                                              units = out), auto_unbox = TRUE, digits = NA), ";\n")
writeLines(js, "graph/bm-data.js")
cat(sprintf("graph/bm-data.js: %d units, %.0f KB\n", length(out), file.size("graph/bm-data.js") / 1024))
