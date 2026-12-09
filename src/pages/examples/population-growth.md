---
layout: ../../layouts/Example.astro
slug: population-growth
---

## The idea

This model shows how to add and remove agents while a simulation runs. The village starts with ten agents. On even-numbered steps two agents are born, and on odd-numbered steps one dies. The population grows by one every two steps.

## Initial condition

```r
library(villager)

initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:10) {
    agent_mgr$add_agent(agent$new(last_name = "Smith"))
  }
}
```

## Model

`current_state$step` is the number of the current step. Agents are added with `add_agent()`, which accepts several agents at once. An agent dies when its `alive` property is set to `FALSE`. A dead agent stays in the village and in the output, so its history isn't lost, but `get_living_agents()` no longer returns it.

```r
births_and_deaths <- function(current_state, previous_state, model_data,
                              agent_mgr, resource_mgr, village_mgr) {
  if (current_state$step %% 2 == 0) {
    agent_mgr$add_agent(
      agent$new(last_name = "Smith"),
      agent$new(last_name = "Smith")
    )
  } else {
    living <- agent_mgr$get_living_agents()
    living[[1]]$alive <- FALSE
  }
}
```

To take an agent out of the village completely, use `agent_mgr$remove_agent(agent$identifier)`.

## Run

```r
smithville <- village$new("smithville", initial_condition, births_and_deaths)
simulation$new(50, list(smithville))$run_model()
```

## Analyse

```r
agents <- read.csv("results/smithville/agents.csv")

living <- aggregate(alive ~ step, data = agents, FUN = sum)
everyone <- aggregate(alive ~ step, data = agents, FUN = length)

plot(everyone$step, everyone$alive, type = "s", lwd = 2, col = "grey60", panel.first = grid(),
     main = "Smithville's population", xlab = "Step", ylab = "Agents")
lines(living, type = "s", col = "#2266b8", lwd = 2.5)
legend("topleft", c("ever born", "living"), col = c("grey60", "#2266b8"),
       lwd = c(2, 2.5), bty = "n")
```

## Try changing

- Make deaths random by picking `living[[sample(length(living), 1)]]`.
- Give newborns a `mother_id` from a living agent to build a family tree.
