---
layout: ../../layouts/Example.astro
slug: migration
---

## The idea

A simulation can contain several villages, each with its own population and its own models. Here, village A starts with 20 women and village B with 20 men. Every step, each woman in A has a 40% chance of moving to B, and each man in B has a 40% chance of moving to A. The two populations mix over time.

## Initial conditions

Each village gets its own initial condition.

```r
library(villager)

initial_condition_a <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:20) {
    agent_mgr$add_agent(agent$new(gender = "female"))
  }
}

initial_condition_b <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:20) {
    agent_mgr$add_agent(agent$new(gender = "male"))
  }
}
```

## Models

`village_mgr` gives a model access to every village in the simulation. `get_village()` looks one up by name. Moving an agent means adding it to the other village's `agent_mgr` and removing it from this one.

```r
move_agents <- function(gender, destination) {
  function(current_state, previous_state, model_data,
           agent_mgr, resource_mgr, village_mgr) {
    other <- village_mgr$get_village(destination)
    for (person in agent_mgr$get_living_agents()) {
      if (person$gender == gender && runif(1) < 0.4) {
        other$agent_mgr$add_agent(person)
        agent_mgr$remove_agent(person$identifier)
      }
    }
  }
}

village_a_model <- move_agents("female", destination = "village_b")
village_b_model <- move_agents("male", destination = "village_a")
```

`move_agents()` returns a model function, so the two villages share the same logic with different settings.

## Run

```r
set.seed(11)
village_a <- village$new("village_a", initial_condition_a, village_a_model)
village_b <- village$new("village_b", initial_condition_b, village_b_model)
simulation$new(10, list(village_a, village_b))$run_model()
```

Within each step, village A's models run before village B's, and both villages are written after all the models have run. An agent that moves is in its new village's output for the step it moved.

## Analyse

```r
a <- read.csv("results/village_a/agents.csv")
b <- read.csv("results/village_b/agents.csv")

table(step = a$step, gender = a$gender)
table(step = b$step, gender = b$gender)
```

The same counts as stacked bars show each village filling with one group as the other leaves.

```r
par(mfrow = c(1, 2), mar = c(4, 4, 2, 1))
colours <- c(female = "#d1495b", male = "#2266b8")
barplot(t(table(a$step, a$gender)), col = colours, border = NA, space = 0.15,
        ylim = c(0, 24), main = "village_a", xlab = "Step", ylab = "Agents")
legend("top", names(colours), fill = colours, border = NA, horiz = TRUE,
       bty = "n")
barplot(t(table(b$step, b$gender)), col = colours, border = NA, space = 0.15,
        ylim = c(0, 24), main = "village_b", xlab = "Step")
```

## Try changing

- Make the chance of moving depend on how crowded the destination is.
- Move resources as well as agents, using `other$resource_mgr`.
