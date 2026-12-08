# app.R : Boltzmann machine dependence explorer (prototype, placeholder data)
# Reads data/legislators.rds and data/edges.rds. No model is fit here;
# every knob just filters precomputed rows.
# Run in RStudio: open this file and click "Run App".

library(shiny)
library(igraph)

legislators <- readRDS("data/legislators.rds")
edges       <- readRDS("data/edges.rds")

COVARIATES <- c("Same party" = "party", "Same state" = "state", "Ideological distance" = "ideology")
PARTY_COL  <- c(D = "#3B6FB6", R = "#C8463D")

ui <- fluidPage(
  titlePanel("Legislative dependence explorer (prototype)"),
  div(style = "background:#FFF4D6; padding:8px; margin-bottom:12px;",
      "Placeholder data: made-up legislators and coefficients, not model results."),
  sidebarLayout(
    sidebarPanel(
      selectInput("chamber", "Chamber", choices = unique(legislators$chamber)),
      selectInput("session", "Congress", choices = NULL),
      checkboxGroupInput("adjust", "Adjust for", choices = COVARIATES),
      # Stand-in for the EBIC gamma path in the real version.
      sliderInput("threshold", "Show couplings at least", min = 0, max = 0.5, value = 0.15, step = 0.01),
      selectInput("focus", "Highlight legislator", choices = NULL)
    ),
    mainPanel(
      tabsetPanel(
        tabPanel("Network", plotOutput("network", height = "600px")),
        tabPanel("Edges", tableOutput("edge_table")),
        tabPanel("Summary", tableOutput("summary"))
      )
    )
  )
)

server <- function(input, output, session) {

  # Congress choices depend on chamber
  observeEvent(input$chamber, {
    updateSelectInput(session, "session",
                      choices = sort(unique(legislators$session[legislators$chamber == input$chamber])))
  })

  leg <- reactive({
    req(input$session)
    subset(legislators, chamber == input$chamber & session == input$session)
  })

  observeEvent(leg(), {
    updateSelectInput(session, "focus", choices = c("None" = "", setNames(leg()$id, leg()$name)))
  })

  # The checkbox set maps to one precomputed spec, e.g. c("state","party") -> "party+state"
  spec <- reactive(if (length(input$adjust)) paste(sort(input$adjust), collapse = "+") else "none")

  shown <- reactive({
    req(input$session)
    e <- edges[edges$chamber == input$chamber & edges$session == input$session &
               edges$spec == spec() & edges$alpha >= input$threshold, ]
    e[order(-e$alpha), ]
  })

  output$network <- renderPlot({
    l <- leg(); e <- shown()
    g <- graph_from_data_frame(e[, c("i", "j")], directed = FALSE, vertices = data.frame(l$id))
    focus <- if (isTruthy(input$focus)) as.integer(input$focus) else NA
    touches <- !is.na(focus) & (e$i == focus | e$j == focus)
    par(mar = c(0, 0, 0, 0))
    plot(g, layout = cbind(l$x, l$y),
         vertex.color = PARTY_COL[l$party],
         vertex.size  = ifelse(l$id %in% focus, 7, 4),
         vertex.label = ifelse(l$id %in% focus, l$name, NA),
         vertex.frame.color = NA,
         edge.width = 1 + 8 * e$alpha,
         edge.color = ifelse(touches, "black", adjustcolor("grey40", 0.5)))
  })

  output$edge_table <- renderTable({
    e <- shown()
    if (isTruthy(input$focus)) e <- e[e$i == as.integer(input$focus) | e$j == as.integer(input$focus), ]
    nm <- setNames(leg()$name, leg()$id)
    data.frame(From = nm[as.character(e$i)], To = nm[as.character(e$j)],
               alpha = round(e$alpha, 3),
               `Odds ratio` = round(exp(4 * e$alpha), 2),  # OR_ij = exp(4 alpha_ij)
               `Same party` = e$same_party == 1, `Same state` = e$same_state == 1,
               check.names = FALSE)
  })

  output$summary <- renderTable({
    e <- shown(); n <- nrow(leg()); pairs <- choose(n, 2)
    data.frame(Measure = c("Spec", "Legislators", "Edges shown", "Density",
                           "Share same-party", "Share same-state"),
               Value = c(spec(), n, nrow(e), sprintf("%.2f%%", 100 * nrow(e) / pairs),
                         if (nrow(e)) sprintf("%.1f%%", 100 * mean(e$same_party)) else "-",
                         if (nrow(e)) sprintf("%.1f%%", 100 * mean(e$same_state)) else "-"))
  })
}

shinyApp(ui, server)
