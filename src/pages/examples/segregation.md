---
layout: ../../layouts/Example.astro
slug: segregation
---

## The idea

In 1971 Thomas Schelling showed that a town can become strongly segregated even when every resident is happy to live as a minority. Here half the villagers wear blue hats and half wear orange. A villager moves to a random empty cell when fewer than 40% of their neighbours wear the same colour. The village sorts itself by hat within a few steps.

## A villager with a hat

villager records the fields that an agent class declares, so the class starts from the fields of `agent` and adds a position and a hat. `as_table()` adds the new fields to the row that villager records at each step.

```r
library(villager)

size <- 15        # the town is a size x size grid
tolerance <- 0.4  # villagers move when fewer than this share of neighbours wear their hat colour

resident <- R6::R6Class("resident",
  inherit = agent,
  public = c(agent$public_fields, list(
    x = NULL,
    y = NULL,
    hat = NULL,
    as_table = function() {
      cbind(super$as_table(), x = self$x, y = self$y, hat = self$hat)
    }
  ))
)
```

## Initial condition

Villagers in blue and orange hats fill 80% of the cells. The rest stay empty, so there is room to move.

```r
initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  cells <- sample(size * size, round(size * size * 0.8))
  for (i in seq_along(cells)) {
    person <- resident$new()
    person$x <- (cells[i] - 1) %% size + 1
    person$y <- (cells[i] - 1) %/% size + 1
    person$hat <- c("blue", "orange")[i %% 2 + 1]
    agent_mgr$add_agent(person)
  }
}
```

## Model

Each step, villagers are visited in a random order. A villager whose share of same-hat neighbours is below `tolerance` moves to a random empty cell.

```r
segregation <- function(current_state, previous_state, model_data,
                        agent_mgr, resource_mgr, village_mgr) {
  people <- agent_mgr$get_living_agents()
  grid <- matrix("", size, size)
  for (p in people) grid[p$x, p$y] <- p$hat
  for (p in sample(people)) {
    near <- grid[max(1, p$x - 1):min(size, p$x + 1), max(1, p$y - 1):min(size, p$y + 1)]
    same <- sum(near == p$hat) - 1
    other <- sum(near != "" & near != p$hat)
    if (same + other > 0 && same / (same + other) < tolerance) {
      empty <- which(grid == "", arr.ind = TRUE)
      spot <- empty[sample(nrow(empty), 1), ]
      grid[p$x, p$y] <- ""
      p$x <- spot[[1]]
      p$y <- spot[[2]]
      grid[p$x, p$y] <- p$hat
    }
  }
}
```

## Run

```r
town <- village$new("town", initial_condition, segregation, resident)
simulation$new(20, list(town))$run_model()
```

## Analyse

The share of same-hat neighbours rises quickly in the first steps and then levels off.

```r
agents <- read.csv("results/town/agents.csv")

like_share <- function(d) {
  grid <- matrix("", size, size)
  grid[cbind(d$x, d$y)] <- d$hat
  shares <- mapply(function(x, y, hat) {
    near <- grid[max(1, x - 1):min(size, x + 1), max(1, y - 1):min(size, y + 1)]
    same <- sum(near == hat) - 1
    other <- sum(near != "" & near != hat)
    if (same + other == 0) NA else same / (same + other)
  }, d$x, d$y, d$hat)
  mean(shares, na.rm = TRUE)
}

by_step <- sapply(split(agents, agents$step), like_share)
plot(as.numeric(names(by_step)), by_step, type = "b", pch = 19, lwd = 2,
     col = "#2266b8", ylim = c(0.4, 1), panel.first = grid(),
     main = "How sorted the village is", xlab = "Step",
     ylab = "Same-hat neighbours")
```

## Try changing

- Raise `tolerance` to 0.5 or 0.6. Small changes in what villagers accept give much stronger segregation.
- Give each unhappy villager only a 25% chance to move each step, so the sorting happens more slowly.
- Add a third hat colour.
