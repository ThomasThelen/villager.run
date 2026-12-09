---
layout: ../../layouts/Example.astro
slug: epidemic
---

## The idea

Compartmental epidemic models sort a population into the susceptible (S), the infected (I) and the recovered (R). In the SIRS form, recovered people lose their immunity after a while and become susceptible again. This version is agent-based. Ninety villagers wander a grid, and an illness passes between neighbours instead of mixing evenly through the population. Healthy villagers wear blue hats, sick ones red and recovered ones yellow. Because immunity wears off, the illness returns in waves.

## A villager with a health status

villager records the fields that an agent class declares, so the class starts from the fields of `agent` and adds a position, a health status and the number of steps spent in that status. `as_table()` adds the new fields to the row that villager records at each step.

```r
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
```

## Initial condition

Ninety villagers are placed on random cells, and the first three are sick.

```r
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
```

## Model

Each step, every villager moves to a random free neighbouring cell. A healthy villager then catches the illness with probability `1 - (1 - infection)^n`, where `n` is the number of sick villagers around it. The sick recover after `sick_days` steps, and the recovered become healthy again after `immune_days` steps. The positions of the sick are recorded before anyone's status changes, so a villager who falls ill this step does not infect others until the next one.

```r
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
```

## Run

```r
town <- village$new("town", initial_condition, outbreak, resident)
simulation$new(40, list(town))$run_model()
```

## Analyse

Counting each status at each step gives the epidemic curves.

```r
agents <- read.csv("results/town/agents.csv")
counts <- table(agents$step, agents$status)
steps <- as.numeric(rownames(counts))
colours <- c(healthy = "#2266b8", sick = "#d1495b", recovered = "#f2c14e")

plot(range(steps), c(0, max(counts)), type = "n", panel.first = grid(),
     main = "Healthy, sick and recovered villagers", xlab = "Step",
     ylab = "Villagers")
for (s in intersect(names(colours), colnames(counts))) {
  lines(steps, counts[, s], col = colours[s], lwd = 2.5)
}
legend("topright", names(colours), col = colours, lwd = 2.5, bty = "n")
```

## Try changing

- Lower `infection` to 0.1 and see whether the illness still takes hold or dies out early.
- Set `immune_days` to a very large number. The model becomes SIR, and the illness passes through once.
- Let sick villagers stay put instead of moving, as a simple form of isolation.
