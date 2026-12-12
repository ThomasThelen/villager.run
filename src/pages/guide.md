---
layout: ../layouts/Doc.astro
title: Guide
description: How to install villager and use it in depth. Covers how a run works, time, randomness, extending the classes, space and geospatial data, several villages, analysing results and performance.
lede: The details behind villager models, one topic at a time. Read Get started first if you haven't built a model yet.
---

<nav class="toc" aria-label="Contents">

- [Install](#install)
- [How a run works](#how-a-run-works)
- [Working with time](#working-with-time)
- [Randomness and reproducibility](#randomness-and-reproducibility)
- [Parameters](#parameters)
- [Extending villager](#extending-villager)
- [Space and geospatial data](#space-and-geospatial-data)
- [Several villages](#several-villages)
- [Analysing results](#analysing-results)
- [Performance](#performance)

</nav>

## Install

villager is on CRAN and needs R 3.5 or newer. Its dependencies, R6, readr and uuid, are installed with it.

```r
install.packages("villager")
packageVersion("villager")
```

The development version has fixes and speed improvements that aren't on CRAN yet, and needs R 4.1 or newer. Install it from GitHub, or as a prebuilt binary from R-universe.

```r
# From GitHub, with the remotes package
remotes::install_github("zizroc/villager")

# From R-universe
install.packages("villager",
                 repos = c("https://zizroc.r-universe.dev", "https://cloud.r-project.org"))
```

Use the CRAN release unless you need a feature from the development version. Everything in this guide works with the CRAN release.

You don't need to install anything to try villager. Every [example](/examples/) runs in your browser.

## How a run works

A simulation is created with a number of steps and a list of villages. Its data writer replaces `agents.csv` and `resources.csv` the first time it writes them in a run, and leaves other files in the results folder unchanged.

```r
sim <- simulation$new(100, list(riverside, hilltop))
sim$run_model()
```

`run_model()` then does the following.

1. The initial condition of every village runs once, in the order the villages are listed. This is step 0, and it isn't written to the results.
2. For each step from 1 to the number of steps, three things happen in turn.
   1. Every village starts the step. Its `previous_state` becomes the state recorded at the end of the last step, which is the initial state at step 1.
   2. Every village runs its models, in the order the villages are listed. Within a village, the models run in the order they were given to `village$new()`.
   3. Every village records its agents and resources, and a row for each is appended to its `agents.csv` and `resources.csv`, with the step number in a `step` column.

Some consequences of this order are useful to know.

- A model sees every change made by the models before it in the same step, including the models of villages listed earlier.
- `previous_state` is the same for every model in a step, whatever order the villages run in.
- An agent moved to another village is written to its new village at the step it moved.
- All villages finish step 5 before any village starts step 6.
- An agent whose `alive` is `FALSE` is still written at every step. Remove it with `agent_mgr$remove_agent(identifier)` to stop recording it.
- Agents and resources are R6 objects. A change to one inside a model is kept without adding it again.

## Working with time

villager counts time in steps. A step is whatever unit your model uses, such as a day, a month or a generation. Inside a model, `current_state$step` is the number of the current step, starting at 1.

### Calendar dates

To use dates, choose the date of step 1 and add the step number to it. This model fills the corn store on 15 September each year.

```r
start <- as.Date("2024-03-01")

harvest <- function(current_state, previous_state, model_data,
                    agent_mgr, resource_mgr, village_mgr) {
  today <- start + current_state$step - 1
  if (format(today, "%m-%d") == "09-15") {
    corn <- resource_mgr$get_resource("corn")
    corn$quantity <- corn$quantity + 500
  }
}
```

The same arithmetic turns the `step` column of the results into dates.

```r
agents <- read.csv("results/riverside/agents.csv")
agents$date <- start + agents$step - 1
```

### Things that happen every few steps

Use the remainder of the step number for events on a fixed cycle. With daily steps, this market runs every seventh day.

```r
market <- function(current_state, previous_state, model_data,
                   agent_mgr, resource_mgr, village_mgr) {
  if (current_state$step %% 7 != 0) return()
  # trade goes here
}
```

To run an existing model less often without changing it, wrap it in a function that checks the step. `every()` returns a model that runs `model` once every `n` steps.

```r
every <- function(n, model) {
  function(current_state, ...) {
    if (current_state$step %% n == 0) model(current_state, ...)
  }
}

riverside <- village$new("riverside", initial_condition,
                         list(daily_chores, every(30, monthly_census)))
```

### Age

An agent's `age` is a number that only changes when a model changes it. Decide on its unit, such as days, and increase it in a model.

```r
birthday <- function(current_state, previous_state, model_data,
                     agent_mgr, resource_mgr, village_mgr) {
  for (person in agent_mgr$get_living_agents()) {
    person$age <- person$age + 1
  }
}
```

### Remembering earlier steps

`previous_state$agent_states` and `previous_state$resource_states` are data frames with a row for each agent and resource at the end of the last step. Every model in a step receives the same `previous_state`, so treat it as read only. To keep values from further back, store them in a field of an agent or in `model_data$events`, which is a list that keeps its contents for the whole run.

```r
record_harvest <- function(current_state, previous_state, model_data,
                           agent_mgr, resource_mgr, village_mgr) {
  corn <- resource_mgr$get_resource("corn")
  model_data$events$corn <- c(model_data$events$corn, corn$quantity)
}
```

<div class="callout">

The agent and resource tables of `current_state` are empty while models run. Use `agent_mgr` and `resource_mgr` to read and change the current values.

</div>

## Randomness and reproducibility

Call `set.seed()` before `run_model()` to get the same results each time the same model runs.

```r
set.seed(42)
simulation$new(365, list(riverside))$run_model()
```

Agent identifiers are the exception. A new UUID is generated for each agent that is created without an identifier, and these differ between runs even with the same seed. Give agents their own identifiers when you need to compare agents across runs.

```r
initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:10) {
    agent_mgr$add_agent(agent$new(identifier = paste0("villager-", i)))
  }
}
```

To run several replicates, change the seed and give each run its own results folder, as shown in [parameter sweeps](#parameter-sweeps).

## Parameters

A model is an ordinary R function, so it can use any value that is in scope when it runs. To give a model parameters, write a function that takes the parameters and returns the model.

```r
harvest <- function(yield) {
  function(current_state, previous_state, model_data,
           agent_mgr, resource_mgr, village_mgr) {
    corn <- resource_mgr$get_resource("corn")
    corn$quantity <- corn$quantity + yield
  }
}

riverside <- village$new("riverside", initial_condition, harvest(yield = 8))
```

Initial conditions take parameters the same way. Values that several models share can also go in `model_data$events` in the initial condition.

### Parameter sweeps

A sweep runs the same model with different parameters or seeds. Create new villages for every run, because a village keeps the agents and resources from its last run. Give each run its own results folder with `data_writer`, then combine the results with the parameters of each run.

```r
runs <- expand.grid(yield = c(6, 8, 10), seed = 1:3)

for (i in seq_len(nrow(runs))) {
  set.seed(runs$seed[i])
  farm <- village$new("farm", initial_condition, harvest(runs$yield[i]))
  writer <- data_writer$new(results_directory = file.path("runs", i))
  simulation$new(30, list(farm), writer = writer)$run_model()
}

results <- do.call(rbind, lapply(seq_len(nrow(runs)), function(i) {
  corn <- read.csv(file.path("runs", i, "farm", "resources.csv"))
  data.frame(run = i, runs[i, ], corn, row.names = NULL)
}))
```

## Extending villager

The agent, resource and data writer classes are R6 classes that you can subclass.

### Agents

Subclass `agent` to give agents more properties. villager builds the columns of `agents.csv` from the fields declared on the agent class, so the subclass

1. declares every field, both the inherited ones and the new ones,
2. accepts the new fields in `initialize()` and passes the rest to `super$initialize()`,
3. overrides `as_table()` so it returns the fields in the same order as they are declared, without `children`.

Pass the class to `village$new()` as its fourth argument. The [random walk example](/examples/custom-agents/) is a complete agent subclass with latitude and longitude.

### Resources

Resources are subclassed the same way, and the class is passed to `village$new()` as its fifth argument. This resource records which crop a field grows.

```r
field <- R6::R6Class("field",
  inherit = villager::resource,
  public = list(
    name = NA,
    quantity = NA,
    crop = NA,

    initialize = function(name = NA, quantity = 0, crop = NA) {
      super$initialize(name, quantity)
      self$crop <- crop
    },

    as_table = function() {
      data.frame(name = self$name, quantity = self$quantity, crop = self$crop)
    }
  )
)

initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  resource_mgr$add_resource(field$new(name = "north", quantity = 40, crop = "maize"),
                            field$new(name = "south", quantity = 25, crop = "beans"))
}

farm <- village$new("farm", initial_condition, list(), villager::agent, field)
```

### Writing results

Subclass `data_writer` and override `write(state, village_name)` to change what is written or where. `state$step` is the step number, and `state$agent_states` and `state$resource_states` are data frames with a row for each agent and resource. This writer writes every tenth step and skips the rest.

```r
sparse_writer <- R6::R6Class("sparse_writer",
  inherit = villager::data_writer,
  public = list(
    every = 10,
    write = function(state, village_name) {
      if (state$step %% self$every == 0) super$write(state, village_name)
    }
  )
)

simulation$new(365, list(riverside), writer = sparse_writer$new())$run_model()
```

A writer can also send each step to a database or keep the tables in memory, as long as it accepts the same two arguments.

## Space and geospatial data

villager has no built-in notion of space. Locations are agent or resource properties, so any spatial representation that R supports can be used.

### Grids

For a grid, give agents `x` and `y` fields and keep track of which cells are taken. The [SIRS epidemic](/examples/epidemic/) and [Schelling segregation](/examples/segregation/) examples move agents on a grid and look up their neighbours with a matrix.

### Coordinates

For real locations, give agents `latitude` and `longitude` fields, as in the [random walk example](/examples/custom-agents/). Inside a model, the sf package gives distances in metres between coordinates.

```r
library(sf)

distance_m <- function(lon1, lat1, lon2, lat2) {
  a <- st_sfc(st_point(c(lon1, lat1)), crs = 4326)
  b <- st_sfc(st_point(c(lon2, lat2)), crs = 4326)
  as.numeric(st_distance(a, b))
}

distance_m(-118.0435, 33.8785, -118.0400, 33.8800)
```

### Landscapes as rasters

A landscape such as soil quality or elevation can be a raster from the terra package. Keep the raster in `model_data$events`, so that every model reads and changes the same copy. This village starts with a random soil quality in each cell. Its model has every agent farm its cell, which adds to the village's corn and lowers the cell's soil quality. The agents need `x` and `y` fields in the raster's coordinates.

```r
library(terra)

initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  soil <- rast(nrows = 20, ncols = 20, xmin = 0, xmax = 20, ymin = 0, ymax = 20)
  values(soil) <- runif(ncell(soil), 0.5, 1)
  model_data$events$soil <- soil
  # Add agents with x and y fields, and a corn resource, here.
}

farm_cells <- function(current_state, previous_state, model_data,
                       agent_mgr, resource_mgr, village_mgr) {
  soil <- model_data$events$soil
  corn <- resource_mgr$get_resource("corn")
  for (person in agent_mgr$get_living_agents()) {
    cell <- cellFromXY(soil, cbind(person$x, person$y))
    quality <- soil[cell][1, 1]
    corn$quantity <- corn$quantity + 10 * quality
    soil[cell] <- quality * 0.95
  }
  model_data$events$soil <- soil
}
```

After the run, the raster is in the village's `model_data$events$soil`. terra rasters can't be saved with `saveRDS()`, so save it with `writeRaster()`.

### Results as spatial data

The coordinates in `agents.csv` can be turned into sf points, then mapped or saved for GIS software.

```r
library(sf)

walk <- read.csv("results/long_beach/agents.csv")
points <- st_as_sf(walk, coords = c("longitude", "latitude"), crs = 4326)
st_write(points, "walk.gpkg", quiet = TRUE)
```

## Several villages

A simulation can run any number of villages. Each village has its own agents, resources, models and `model_data`, and its own folder in the results.

```r
riverside <- village$new("riverside", riverside_start, list(farming, trade))
hilltop <- village$new("hilltop", hilltop_start, list(herding, trade))
simulation$new(100, list(riverside, hilltop))$run_model()
```

Every model receives `village_mgr`, which contains all the villages in the simulation. `village_mgr$get_village("hilltop")` returns that village, so a model can read its `previous_state` or change its agents and resources through its `agent_mgr` and `resource_mgr`.

To share values that don't belong to any village, create an environment before the run and use it in the models. Villages run their models in the order they are listed, so a value written by `riverside` is seen by `hilltop` in the same step.

```r
market <- new.env()
market$price <- 1

trade <- function(current_state, previous_state, model_data,
                  agent_mgr, resource_mgr, village_mgr) {
  corn <- resource_mgr$get_resource("corn")
  if (corn$quantity > 100) market$price <- market$price * 0.99
}
```

To move an agent, add it to the other village's `agent_mgr` and remove it from its own. See [migration between villages](/examples/migration/).

## Analysing results

Each village's results are two CSV files in `results/<village name>/`. `agents.csv` has one row per agent per step, and `resources.csv` has one row per resource per step. Both have a `step` column.

```r
library(dplyr)
library(ggplot2)

agents <- read.csv("results/riverside/agents.csv")

agents |>
  filter(alive) |>
  count(step) |>
  ggplot(aes(step, n)) +
  geom_line() +
  labs(x = "Step", y = "Living agents")
```

To combine several villages, read each folder and add the village name as a column.

```r
villages <- list.dirs("results", full.names = FALSE, recursive = FALSE)
resources <- do.call(rbind, lapply(villages, function(v) {
  cbind(village = v, read.csv(file.path("results", v, "resources.csv")))
}))
```

## Performance

Each step, every agent and resource is converted to a row of a table before it is written. With many agents this takes most of the run time. In our benchmarks of villager 2.0, a carrying capacity model with 1,000 agents took about 34 seconds for 100 steps, so villager 2.0 suits models with up to a few thousand agents.

These make a model faster.

- **Remove agents you no longer need.** Dead agents are still converted and written at every step until they are removed.
- **Look up resources once per step.** `get_resource()` and `get_agent()` search the whole list on every call. Call them before a loop over agents instead of inside it.
- **Write fewer steps.** A writer like [`sparse_writer`](#writing-results) reduces the time spent writing CSV files. The conversion to tables still happens every step.
- **Develop with a small model.** Use few agents and steps while writing a model, then scale up.

