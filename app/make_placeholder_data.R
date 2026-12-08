# make_placeholder_data.R
# Builds made-up data for the app prototype. Nothing here comes from a fit.
# Run once from the app folder:  Rscript make_placeholder_data.R
# Writes data/legislators.rds and data/edges.rds, the two files app.R reads.
# Swapping in real results later = writing these same two files from your fits.

library(igraph)
set.seed(504)

# ---- Made-up "true" coefficients ------------------------------------------
# Placeholder version of alpha_ij = gamma' W_ij + rho_ij:
# each dyadic covariate adds a known amount to the raw coupling,
# and rho_ij is the sparse residual dependence you'd actually care about.
COEF <- c(party    = 0.15,   # same party adds 0.15
          state    = 0.25,   # same state adds 0.25
          ideology = -0.10)  # each unit of ideological distance subtracts 0.10
RHO_DENSITY <- 0.02          # share of pairs with nonzero residual dependence
RHO_RANGE   <- c(0.05, 0.30) # size of those residual couplings

CHAMBERS <- list(Senate = list(n = 100, per_state = 2),
                 House  = list(n = 120, per_state = NA))  # scaled-down placeholder
SESSIONS <- 108:110
STATES   <- state.abb

# ---- Legislators ------------------------------------------------------------
make_legislators <- function(chamber, session) {
  cfg <- CHAMBERS[[chamber]]
  n <- cfg$n
  party <- sample(c("D", "R"), n, replace = TRUE)
  state <- if (!is.na(cfg$per_state)) rep(STATES, each = cfg$per_state)
           else sample(STATES, n, replace = TRUE)
  ideology <- rnorm(n, mean = ifelse(party == "D", -0.4, 0.4), sd = 0.2)
  data.frame(chamber, session, id = seq_len(n),
             name = paste("Legislator", seq_len(n)),
             party, state, ideology)
}

# ---- Dyads, covariates, and one coupling per adjustment spec ---------------
# A "spec" is the set of covariates adjusted for. Adjusting for a covariate
# removes its contribution, so the 2^3 = 8 specs run from "none" (raw
# co-voting) to "ideology+party+state" (residual rho only, plus noise).
SPECS <- unlist(lapply(0:3, function(k)
  combn(names(COEF), k, function(s) if (length(s)) paste(sort(s), collapse = "+") else "none")))

make_edges <- function(leg) {
  pr <- t(combn(nrow(leg), 2))
  i <- pr[, 1]; j <- pr[, 2]
  W <- cbind(party    = as.numeric(leg$party[i] == leg$party[j]),
             state    = as.numeric(leg$state[i] == leg$state[j]),
             ideology = abs(leg$ideology[i] - leg$ideology[j]))
  rho <- ifelse(runif(length(i)) < RHO_DENSITY, runif(length(i), RHO_RANGE[1], RHO_RANGE[2]), 0)
  noise <- rnorm(length(i), 0, 0.01)

  do.call(rbind, lapply(SPECS, function(spec) {
    adjusted <- if (spec == "none") character(0) else strsplit(spec, "\\+")[[1]]
    kept <- setdiff(names(COEF), adjusted)           # contributions left in
    alpha <- rho + noise + as.vector(W[, kept, drop = FALSE] %*% COEF[kept])
    data.frame(chamber = leg$chamber[1], session = leg$session[1], spec,
               i, j, alpha, same_party = W[, "party"], same_state = W[, "state"])
  }))
}

# ---- Fixed node positions --------------------------------------------------
# Computed once per chamber-session so the plot doesn't jump around when knobs move.
add_layout <- function(leg, edges) {
  e <- subset(edges, spec == "none" & alpha > 0.2)
  g <- graph_from_data_frame(e[, c("i", "j")], directed = FALSE, vertices = data.frame(leg$id))
  xy <- layout_with_fr(g)
  leg$x <- xy[, 1]; leg$y <- xy[, 2]
  leg
}

legislators <- list(); edges <- list()
for (ch in names(CHAMBERS)) for (s in SESSIONS) {
  leg <- make_legislators(ch, s)
  e <- make_edges(leg)
  legislators[[length(legislators) + 1]] <- add_layout(leg, e)
  edges[[length(edges) + 1]] <- e
}

dir.create("data", showWarnings = FALSE)
saveRDS(do.call(rbind, legislators), "data/legislators.rds")
saveRDS(do.call(rbind, edges), "data/edges.rds")
cat("Wrote data/legislators.rds and data/edges.rds\n")
