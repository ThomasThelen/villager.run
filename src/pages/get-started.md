---
layout: ../layouts/Doc.astro
title: Get started
eyebrow: Guide
description: Install villager and build your first agent-based model in R. Covers agents, resources, villages, simulations and reading the output.
lede: Install the package, learn the five building blocks, and run a first model. This page takes about fifteen minutes to read.
---

## Install

villager is on CRAN and needs R 3.5 or newer.

```r
install.packages("villager")
```

The development version on GitHub has features that aren't on CRAN yet, such as moving agents between villages.

```r
# install.packages("remotes")
remotes::install_github("zizroc/villager")
```

## How a villager model is put together

A model has five parts.

1. **Agents** are the individuals being simulated.
2. **Resources** are named quantities that agents use, such as food or money.
3. **An initial condition** is a function that creates the starting agents and resources.
4. **Models** are functions that change agents and resources once per time step.
5. **A simulation** runs one or more villages for a number of steps and writes the state after each step to disk.

A **village** groups one initial condition, one or more models, and the agents and resources they act on.

## Agents

An agent is an R6 object. Create one with `agent$new()`. Every argument is optional.

```r
person <- agent$new(first_name = "Ada", last_name = "Rivera", age = 9125, gender = "female")
person$age <- person$age + 1
person$alive <- FALSE
```

Agents have these properties: `identifier`, `first_name`, `last_name`, `age`, `gender`, `profession`, `health` (100 by default), `alive` (`TRUE` by default), `mother_id`, `father_id`, `partner` and `children`. If you don't give an `identifier`, a UUID is generated. To give agents your own properties, see [Agents with locations](/examples/custom-agents/).

Because agents are R6 objects, they are modified in place. A change made to an agent inside a model is kept without adding the agent again.

## Resources

A resource has a `name` and a `quantity`.

```r
corn <- resource$new(name = "corn", quantity = 100)
corn$quantity <- corn$quantity - 10
```

## The initial condition

The initial condition runs once, before the first time step. villager calls it with four arguments. The two you will use most are `agent_mgr` and `resource_mgr`, which add agents and resources to the village.

```r
initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:10) {
    agent_mgr$add_agent(agent$new(age = sample(0:20000, 1)))
  }
  resource_mgr$add_resource(
    resource$new(name = "corn", quantity = 100),
    resource$new(name = "fish", quantity = 50)
  )
}
```

`model_data$events` is a list that keeps its contents between steps. Use it for parameters and anything else a model needs to remember.

## Models

A model is a function that runs once per time step, with this signature:

```r
my_model <- function(current_state, previous_state, model_data,
                     agent_mgr, resource_mgr, village_mgr) {
  # current_state$step is the number of the current time step
}
```

Write all six arguments even if you don't use them. The CRAN release calls models with the first five, and the development version also passes `village_mgr`. A function with all six works with both.

The managers do most of the work.

| Call | What it does |
| --- | --- |
| `agent_mgr$add_agent(a, b, ...)` | Adds one or more agents to the village |
| `agent_mgr$get_living_agents()` | Returns a list of agents whose `alive` is `TRUE` |
| `agent_mgr$get_agent(id)` | Returns the agent with that identifier |
| `agent_mgr$remove_agent(id)` | Removes the agent with that identifier |
| `agent_mgr$connect_agents(a, b)` | Sets each agent's `partner` to the other's identifier |
| `resource_mgr$add_resource(r, ...)` | Adds one or more resources |
| `resource_mgr$get_resource(name)` | Returns the resource with that name |
| `resource_mgr$remove_resource(name)` | Removes the resource with that name |

Here is a model that ages every living agent by one day and makes them farmers once they turn twelve:

```r
grow_up <- function(current_state, previous_state, model_data,
                    agent_mgr, resource_mgr, village_mgr) {
  for (person in agent_mgr$get_living_agents()) {
    person$age <- person$age + 1
    if (person$age >= 12 * 365) {
      person$profession <- "farmer"
    }
  }
}
```

## Villages and simulations

A village is created from a name, an initial condition and one or more models. Several models run in the order you list them.

```r
riverside <- village$new("riverside", initial_condition, list(grow_up, my_model))
```

A simulation runs a list of villages for a number of steps. A step is whatever unit of time your model uses. In these examples it is a day.

```r
set.seed(42)
sim <- simulation$new(365, list(riverside))
sim$run_model()
```

Call `set.seed()` before `run_model()` if your models use random numbers and you want the same results every run.

## Reading the results

After each step, the state of every agent and resource is appended to two CSV files per village:

```
results/
  riverside/
    agents.csv      one row per agent per step
    resources.csv   one row per resource per step
```

Each row has a `step` column, so the files can be filtered or grouped by time like any data frame.

```r
agents <- read.csv("results/riverside/agents.csv")
population <- aggregate(alive ~ step, data = agents, FUN = sum)
plot(population, type = "l", ylab = "Living agents")
```

<div class="callout">

**The `results` folder is cleared when a simulation is created.** Copy files you want to keep, or give each run its own folder:

```r
writer <- data_writer$new(results_directory = "runs/baseline")
sim <- simulation$new(365, list(riverside), writer = writer)
```

</div>

## Next steps

- Work through the [examples](/examples/). Each one is a complete model with its analysis.
- Read the [reference manual](https://cran.r-project.org/web/packages/villager/villager.pdf) for every class and method.
- Ask questions or report bugs in <a href="https://github.com/zizroc/villager/issues" target="_blank" rel="noopener">GitHub issues</a>.
- If villager helps your research, please [cite the paper](/cite/).
