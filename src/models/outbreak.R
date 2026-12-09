library(villager)

size <- 15         # the village is a size x size grid
infection <- 0.25  # chance per sick neighbour per step
sick_days <- 5     # steps a villager stays sick
immune_days <- 10  # steps a recovered villager stays immune

# villager records the fields that a class declares, so the class
# starts from the fields of agent and adds its own.
resident <- R6::R6Class("resident",
  inherit = agent,
  public = c(agent$public_fields, list(
    x = NULL,
    y = NULL,
    status = NULL,
    days = NULL,
    as_table = function() {
      cbind(super$as_table(), x = self$x, y = self$y,
            status = self$status, days = self$days)
    }
  ))
)

initial_condition <- function(current_state, model_data,
                              agent_mgr, resource_mgr) {
  cells <- sample(size * size, 90)
  for (i in seq_along(cells)) {
    person <- resident$new()
    person$x <- (cells[i] - 1) %% size + 1
    person$y <- (cells[i] - 1) %/% size + 1
    person$status <- if (i <= 3) "sick" else "healthy"
    person$days <- 0
    agent_mgr$add_agent(person)
  }
}

outbreak <- function(current_state, previous_state, model_data,
                     agent_mgr, resource_mgr, village_mgr) {
  people <- agent_mgr$get_living_agents()

  # Each villager steps to a random free neighbouring cell
  taken <- matrix(FALSE, size, size)
  for (p in people) taken[p$x, p$y] <- TRUE
  for (p in sample(people)) {
    to <- c(p$x, p$y) + sample(-1:1, 2, replace = TRUE)
    if (all(to >= 1 & to <= size) && !taken[to[1], to[2]]) {
      taken[p$x, p$y] <- FALSE
      p$x <- to[1]
      p$y <- to[2]
      taken[p$x, p$y] <- TRUE
    }
  }

  # Where the sick are before anyone's status changes
  sick <- matrix(FALSE, size, size)
  for (p in people) if (p$status == "sick") sick[p$x, p$y] <- TRUE

  for (p in people) {
    p$days <- p$days + 1
    if (p$status == "healthy") {
      rows <- max(1, p$x - 1):min(size, p$x + 1)
      cols <- max(1, p$y - 1):min(size, p$y + 1)
      n <- sum(sick[rows, cols])
      if (runif(1) < 1 - (1 - infection)^n) {
        p$status <- "sick"
        p$days <- 0
      }
    } else if (p$status == "sick" && p$days >= sick_days) {
      p$status <- "recovered"
      p$days <- 0
    } else if (p$status == "recovered" && p$days >= immune_days) {
      p$status <- "healthy"
      p$days <- 0
    }
  }
}

town <- village$new("town", initial_condition, outbreak, resident)
simulation$new(40, list(town))$run_model()
