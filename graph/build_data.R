# build_data.R : fits -> the files the site reads.
# Usage (from the repo root):  Rscript graph/build_data.R
#
# Inputs
#   app_real/data/units.rds, legislators.rds   (pipeline/04_app_data.R): unit metadata and the
#       pseudonymized legislators (random 3-character codes per session; no names, districts,
#       seat numbers or ids). Their row order is the member order of the fits.
#   ~/legiscan-data/fits_all/*.rds              (pipeline/03_fit_all.R): every selection rule x
#       {lasso, refit, refit + floor}.
# Outputs
#   graph/bm-data.js        window.BM_DATA, loaded by network.html. Per unit: metadata, nodes,
#       and the operating-point edges: EBIC (exact binomial) gamma 0, .25, .5, .75, 1, refit alpha,
#       kept by the floor at C = 1 (f000 ... f100; 0 = not kept at that gamma). Small.
#   graph/hood/<unit>.json  every other view, fetched only when someone opens "Under the hood":
#       per rule, the selected edges with lasso (l) and refit (r) alpha and the C = 1 keep flag (k).
#   graph/fish-example.js   window.BM_FISH, the worked example on the opener page.
# CV is not shipped (placeholder on the site): its folds reuse ideal points fit on all roll calls.

suppressMessages({ library(jsonlite); library(igraph) })
FITS <- path.expand("~/legiscan-data/fits_all")
units <- readRDS("app_real/data/units.rds")
leg   <- readRDS("app_real/data/legislators.rds")
stopifnot(!any(c("district", "people_id") %in% names(leg)), all(grepl("^[A-Z][A-Z2-9]{2}$", leg$name)))

G <- c("000", "025", "050", "075", "100")
HOOD_RULES <- c(paste0("ex_", G), paste0("ap_", G), "AIC")
label <- ifelse(units$year_start == units$year_end, as.character(units$year_start),
                paste0(units$year_start, "–", units$year_end))
label <- ifelse(units$state == "US", sub(" Congress", "", units$session_name), label)
r4 <- function(x) round(x, 4)

dir.create("graph/hood", showWarnings = FALSE)
unlink(Sys.glob("graph/hood/*.json"))
out <- vector("list", nrow(units))
for (k in seq_len(nrow(units))) {
  u <- units[k, ]
  f <- readRDS(file.path(FITS, paste0(u$unit, ".rds")))
  stopifnot(identical(f$summ$status, "ok"))
  l <- leg[leg$unit == u$unit, ]; l <- l[order(l$id), ]
  stopifnot(nrow(l) == nrow(f$members), isTRUE(all.equal(l$ideal, round(f$members$x, 3))))
  e <- f$edges; S <- f$sel; rownames(S) <- S$rule

  # operating point: union of edges kept at any exact-EBIC gamma
  K1 <- as.matrix(e[, paste0("k1_ex_", G)]); on <- which(rowSums(K1) > 0)
  fl <- lapply(G, function(g) I(r4(ifelse(e[[paste0("k1_ex_", g)]], e[[paste0("r_ex_", g)]], 0))[on]))
  names(fl) <- paste0("f", G)
  gs <- S[paste0("ex_", G), ]
  out[[k]] <- list(id = u$unit, st = u$state, ch = u$chamber, label = label[k], session = u$session_name,
    yr = u$year_start, members = u$members, rc_floor = u$rc_floor, rc = u$rc_kept,
    irt = u$irt_accuracy, pairs = u$pairs, maj = u$majority,
    g = list(sel = I(gs$edges), kept = I(gs$kept1), tau = I(r4(gs$tau1)), d = I(gs$d)),
    # I(): keep length-1 vectors as JSON arrays (auto_unbox would turn a 1-edge session into scalars)
    n = list(name = I(l$name), party = I(l$party), ideal = I(l$ideal)),
    e = c(list(i = I(e$i[on] - 1L), j = I(e$j[on] - 1L)), fl))

  # under the hood: all rules, sparse per rule (indices into the unit's edge list)
  rules <- lapply(HOOD_RULES, function(r) {
    s <- which(e[[paste0("l_", r)]] != 0)
    list(x = I(s - 1L), l = I(r4(e[[paste0("l_", r)]][s])), r = I(r4(e[[paste0("r_", r)]][s])),
         k = I(as.integer(e[[paste0("k1_", r)]][s])),
         sel = S[r, "edges"], kept = S[r, "kept1"], tau = r4(S[r, "tau1"]), d = S[r, "d"],
         boundary = S[r, "at_boundary"] && S[r, "edges"] > 0, refit_ok = S[r, "refit_ok"])
  })
  names(rules) <- HOOD_RULES
  writeLines(toJSON(list(i = I(e$i - 1L), j = I(e$j - 1L), rules = rules), auto_unbox = TRUE, digits = NA),
             file.path("graph/hood", paste0(u$unit, ".json")))
}
states <- c(setNames(state.name, state.abb), US = "US Congress")
js <- paste0("window.BM_DATA = ", toJSON(list(generated = format(Sys.time(), "%Y-%m-%d"),
                                              states = as.list(states[unique(units$state)]),
                                              units = out), auto_unbox = TRUE, digits = NA), ";\n")
writeLines(js, "graph/bm-data.js")
hood_kb <- sum(file.size(Sys.glob("graph/hood/*.json"))) / 1024
cat(sprintf("graph/bm-data.js: %d units, %.0f KB; graph/hood: %d files, %.0f KB total, largest %.0f KB\n",
            length(out), file.size("graph/bm-data.js") / 1024, length(Sys.glob("graph/hood/*.json")), hood_kb,
            max(file.size(Sys.glob("graph/hood/*.json"))) / 1024))

# ---- worked example for the opener: Alabama House 2011, EBIC 0.5 (exact)
EX <- "AL_2011-2011_131_House"
f <- readRDS(file.path(FITS, paste0(EX, ".rds"))); e <- f$edges
l <- leg[leg$unit == EX, ]; l <- l[order(l$id), ]
s <- e[e$l_ex_050 != 0, ]
conn <- sort(unique(c(s$i, s$j)))
set.seed(2011)
g <- graph_from_data_frame(data.frame(match(s$i, conn), match(s$j, conn)), directed = FALSE,
                           vertices = data.frame(seq_along(conn)))
xy <- layout_with_fr(g, niter = 2000)
xy <- sweep(xy, 2, apply(xy, 2, min)); xy <- sweep(xy, 2, apply(xy, 2, max), "/")
S <- f$sel[f$sel$rule == "ex_050", ]
fish <- list(members = f$summ$members, K = f$summ$rc_kept, pairs = f$summ$pairs, tau = r4(S$tau1), d = S$d,
  nodes = list(x = I(round(xy[, 1], 4)), y = I(round(xy[, 2], 4)), party = I(l$party[conn])),
  edges = list(s = I(match(s$i, conn) - 1L), t = I(match(s$j, conn) - 1L),
               l = I(r4(s$l_ex_050)), r = I(r4(s$r_ex_050)), k = I(as.integer(s$k1_ex_050))))
writeLines(paste0("window.BM_FISH = ", toJSON(fish, auto_unbox = TRUE, digits = NA), ";\n"), "graph/fish-example.js")
cat(sprintf("graph/fish-example.js: %d nodes, %d selected, %d kept\n", length(conn), nrow(s), sum(s$k1_ex_050)))
