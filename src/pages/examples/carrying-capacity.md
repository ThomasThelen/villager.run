---
layout: ../../layouts/Example.astro
slug: carrying-capacity
---

## The idea

Thirty villagers share one store of corn. Each day a random harvest adds about 20 units, and each villager eats one. That is ten fewer than they need, so the store eventually runs dry. Villagers who can't eat lose health, and those who reach zero health die. The population falls until it is about the size the harvest can feed. Ecologists call this the land's _carrying capacity_.

## Initial condition

Thirty agents with default properties, and a starting store of 200 corn.

```r
library(villager)

initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:30) {
    agent_mgr$add_agent(agent$new())
  }
  resource_mgr$add_resource(resource$new(name = "corn", quantity = 200))
}
```

## Model

Each step the harvest is drawn from a Poisson distribution with a mean of 20. The villagers are shuffled with `sample()` so that the same people aren't always last in line.

```r
daily_life <- function(current_state, previous_state, model_data,
                       agent_mgr, resource_mgr, village_mgr) {
  corn <- resource_mgr$get_resource("corn")
  corn$quantity <- corn$quantity + rpois(1, 20)
  for (person in sample(agent_mgr$get_living_agents())) {
    if (corn$quantity > 0) {
      corn$quantity <- corn$quantity - 1
    } else {
      person$health <- person$health - 5
      if (person$health <= 0) person$alive <- FALSE
    }
  }
}
```

`corn` is an R6 object, so changing `corn$quantity` changes the resource in the village directly. Nothing needs to be returned.

## Run

```r
set.seed(1)
riverside <- village$new("riverside", initial_condition, daily_life)
simulation$new(150, list(riverside))$run_model()
```

## Analyse

Each row of `agents.csv` is one agent at one step, and `alive` is `TRUE` or `FALSE`. Summing `alive` for each step gives the living population.

```r
agents <- read.csv("results/riverside/agents.csv")
corn <- read.csv("results/riverside/resources.csv")

population <- aggregate(alive ~ step, data = agents, FUN = sum)

par(mfrow = c(2, 1), mar = c(4, 4, 2, 1))
plot(population$step, population$alive, type = "s", lwd = 2, col = "#2266b8", panel.first = grid(),
     main = "Living villagers", xlab = "Step", ylab = "")
abline(h = 20, lty = 2, col = "grey40")
plot(corn$step, corn$quantity, type = "l", lwd = 2, col = "#e09f3e",
     panel.first = grid(), main = "Corn in store", xlab = "Step", ylab = "")
```

The dashed line marks 20 villagers, the number the average harvest can feed.

## Try changing

- Raise the mean harvest in `rpois(1, 20)` and watch where the population settles.
- Let well-fed villagers recover with `person$health <- min(100, person$health + 1)`.
- Add a second resource, such as fish, that villagers eat when the corn runs out.
