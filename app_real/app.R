# app.R : Boltzmann machine dependence explorer, real LegiScan fits.
# Reads data/{units,legislators,edges}.rds, written by pipeline/04_app_data.R.
# Model per chamber-session: Pr(y_ik = 1 | y_-i,k) = logit^-1(2 b_i + c f_ik + 2 sum_j alpha_ij y_jk),
# f_ik = leave-one-out 1D IRT field (ideology); alpha_ij = coupling, L1 path, lambda by EBIC.
# No model is fit here; every control filters precomputed rows.

library(shiny)
library(igraph)

units       <- readRDS("data/units.rds")
legislators <- readRDS("data/legislators.rds")
edges       <- readRDS("data/edges.rds")

PARTY_COL <- c(D = "#3B6FB6", R = "#C8463D")
party_col <- function(p) ifelse(p %in% names(PARTY_COL), PARTY_COL[p], "#8C8C8C")
GAMMA_COL <- c("0.25" = "a025", "0.5" = "a050", "1" = "a100")
units$label <- with(units, ifelse(year_start == year_end, as.character(year_start),
                                  paste0(year_start, "-", year_end)))
units$label <- ifelse(units$state == "US", sub(" Congress", "", units$session_name), units$label)
STATE_NAMES <- setNames(c(state.abb, "US"), c(state.name, "US Congress"))

ui <- fluidPage(
  titlePanel("Legislative dependence explorer"),
  div(style = "background:#EEF3F8; padding:8px; margin-bottom:12px;",
      "Boltzmann machine couplings from LegiScan roll calls: dependence between legislators ",
      "beyond what a one-dimensional ideology model predicts. Edges are selected by EBIC; ",
      "a coupling alpha corresponds to an odds ratio of exp(4 alpha)."),
  sidebarLayout(
    sidebarPanel(width = 3,
      # Congress appears once its fits are in the data
      radioButtons("level", NULL, if ("US" %in% units$state) c("State legislatures" = "state", "Congress" = "us")
                                  else c("State legislatures" = "state"), inline = TRUE),
      conditionalPanel("input.level == 'state'",
        selectInput("state", "State", choices = STATE_NAMES[STATE_NAMES %in% setdiff(units$state, "US")])),
      selectInput("chamber", "Chamber", choices = NULL),
      selectInput("session", "Session", choices = NULL),
      radioButtons("gamma", "EBIC gamma (higher = fewer edges)", names(GAMMA_COL), selected = "0.5", inline = TRUE),
      sliderInput("threshold", "Show |alpha| at least", min = 0, max = 1, value = 0, step = 0.01),
      radioButtons("sign", "Couplings", c("All" = "all", "Positive" = "pos", "Negative" = "neg"), inline = TRUE),
      selectInput("focus", "Highlight legislator", choices = NULL)
    ),
    mainPanel(width = 9,
      tabsetPanel(
        tabPanel("Network", plotOutput("network", height = "640px"),
                 helpText("Node color: party. Solid dark edges: positive coupling (vote together more than ideology predicts); ",
                          "dashed orange: negative. Width: |alpha|, scaled within the session. Legislators with no edges ",
                          "sit faded on the outer ring, ordered by ideal point. Positions fixed per session.")),
        tabPanel("Edges", tableOutput("edge_table")),
        tabPanel("Session summary", tableOutput("summary")),
        tabPanel("All sessions", helpText("Edges at EBIC gamma 0.5 for every fitted chamber-session in this state (or Congress)."),
                 tableOutput("all_sessions"))
      )
    )
  )
)

server <- function(input, output, session) {
  st <- reactive(if (input$level == "us") "US" else req(input$state))

  observeEvent(st(), {
    ch <- sort(unique(units$chamber[units$state == st()]))
    updateSelectInput(session, "chamber", choices = ch, selected = if ("House" %in% ch) "House" else ch[1])
  })
  observeEvent(list(st(), input$chamber), {
    u <- units[units$state == st() & units$chamber == input$chamber, ]
    u <- u[order(-u$year_start), ]
    lab <- sprintf("%s  (%d edges)", u$label, u$edges)
    sel <- if (any(u$edges > 0)) u$unit[u$edges > 0][1] else u$unit[1]
    updateSelectInput(session, "session", choices = setNames(u$unit, lab), selected = sel)
  })

  unit <- reactive({ req(input$session); validate(need(input$session %in% units$unit, "")); input$session })
  info <- reactive(units[units$unit == unit(), ])
  leg  <- reactive(legislators[legislators$unit == unit(), ])

  observeEvent(leg(), {
    l <- leg(); l <- l[order(l$name), ]
    updateSelectInput(session, "focus", choices = c("None" = "", setNames(l$id, l$name)))
  })

  shown <- reactive({
    e <- edges[edges$unit == unit(), ]
    a <- e[[GAMMA_COL[[input$gamma]]]]
    keep <- a != 0 & abs(a) >= input$threshold &
            (input$sign == "all" | (input$sign == "pos" & a > 0) | (input$sign == "neg" & a < 0))
    e <- e[keep, ]; e$alpha <- a[keep]
    e[order(-abs(e$alpha)), ]
  })

  output$network <- renderPlot({
    l <- leg(); e <- shown()
    g <- graph_from_data_frame(data.frame(e$i, e$j), directed = FALSE, vertices = data.frame(l$id))
    focus <- if (isTruthy(input$focus)) as.integer(input$focus) else NA
    touches <- !is.na(focus) & (e$i == focus | e$j == focus)
    has_edge <- l$id %in% c(e$i, e$j)
    amax <- max(abs(edges[edges$unit == unit(), GAMMA_COL[["0.25"]]]), 1e-9)   # fixed per session
    ecol <- ifelse(e$alpha > 0, "#1A1A1A", "#E07B00")
    if (!is.na(focus)) ecol[!touches] <- adjustcolor(ecol[!touches], 0.2)
    par(mar = c(0, 0, 2, 0))
    plot(g, layout = cbind(l$x, l$y), rescale = FALSE, xlim = c(-1.3, 1.3), ylim = c(-1.3, 1.3), asp = 1,
         vertex.color = ifelse(has_edge | l$id %in% focus, party_col(l$party), adjustcolor(party_col(l$party), 0.35)),
         vertex.size  = ifelse(l$id %in% focus, 9, ifelse(has_edge, 6, 3.5)),
         vertex.label = ifelse(l$id %in% focus, l$name, NA), vertex.label.color = "black",
         vertex.label.dist = 1.2, vertex.frame.color = NA,
         edge.width = 1.5 + 5 * abs(e$alpha) / amax,
         edge.lty = ifelse(e$alpha > 0, 1, 2),
         edge.color = ecol)
    title(sprintf("%s %s, %s: %d legislators, %d edges (%d positive, %d negative)",
                  info()$state, info()$chamber, info()$label, nrow(l), nrow(e), sum(e$alpha > 0), sum(e$alpha < 0)),
          font.main = 1, cex.main = 1)
    if (!nrow(e)) text(0, 0, if (input$gamma != "0.25") "No edges at this setting.\nTry EBIC gamma 0.25 or a lower threshold."
                             else "No edges at this setting.", cex = 1.2, col = "grey30")
  })

  output$edge_table <- renderTable({
    e <- shown(); l <- leg()
    if (isTruthy(input$focus)) e <- e[e$i == as.integer(input$focus) | e$j == as.integer(input$focus), ]
    validate(need(nrow(e) > 0, "No edges at this setting."))
    li <- l[match(e$i, l$id), ]; lj <- l[match(e$j, l$id), ]
    data.frame(`Legislator 1` = li$name,
               `Legislator 2` = lj$name,
               alpha = round(e$alpha, 3),
               `Odds ratio` = round(exp(4 * e$alpha), 2),   # OR_ij = exp(4 alpha_ij)
               `Same party` = li$party == lj$party,
               `Ideal points` = sprintf("%.2f, %.2f", li$ideal, lj$ideal),
               check.names = FALSE)
  })

  output$summary <- renderTable({
    u <- info(); e <- shown()
    data.frame(Measure = c("Session", "Legislators", "Floor roll calls", "Contested roll calls used",
                           "Majority party", "IRT leave-one-out accuracy", "Pairs ever seated together",
                           "Edges at gamma 0.25 / 0.5 / 1", "Edges shown", "Positive / negative shown",
                           "Same-party share of shown edges"),
               Value = c(u$session_name, u$members, u$rc_floor, u$rc_kept, u$majority,
                         sprintf("%.1f%%", 100 * u$irt_accuracy), u$pairs,
                         sprintf("%d / %d / %d", u$edges_g025, u$edges, u$edges_g100), nrow(e),
                         sprintf("%d / %d", sum(e$alpha > 0), sum(e$alpha < 0)),
                         if (nrow(e)) { l <- leg(); sprintf("%.0f%%", 100 * mean(l$party[match(e$i, l$id)] == l$party[match(e$j, l$id)])) } else "-"))
  })

  output$all_sessions <- renderTable({
    u <- units[units$state == st(), ]; u <- u[order(u$chamber, -u$year_start), ]
    data.frame(Chamber = u$chamber, Session = u$label, Legislators = u$members, `Roll calls` = u$rc_kept,
               Edges = u$edges, `Per 100 pairs` = sprintf("%.2f", 100 * u$edges / u$pairs),
               `Positive` = u$pos_edges, `Negative` = u$neg_edges, check.names = FALSE)
  })
}

shinyApp(ui, server)
