---
layout: ../../layouts/Example.astro
slug: custom-agents
---

## The idea

The built-in agent has demographic properties such as age, health and parents. Most models need more than that. This example subclasses `agent` to add `latitude` and `longitude`, then moves one agent on a random walk.

## Subclass the agent

villager builds its output tables from the fields declared on the agent class. A subclass therefore needs three things:

1. It declares every field, both the inherited ones and the new ones.
2. It accepts the new fields in `initialize()` and passes the rest to `super$initialize()`.
3. It overrides `as_table()` so the new fields are written to `agents.csv`. The columns must be in the same order as the field declarations, without `children`.

```r
library(villager)

gps_agent <- R6::R6Class("gps_agent",
  inherit = villager::agent,
  public = list(
    age = NULL,
    alive = NULL,
    children = NULL,
    father_id = NULL,
    first_name = NULL,
    gender = NULL,
    health = NULL,
    identifier = NULL,
    last_name = NULL,
    mother_id = NULL,
    partner = NULL,
    profession = NULL,
    latitude = NULL,
    longitude = NULL,

    initialize = function(identifier = NA, first_name = NA, last_name = NA,
                          age = 0, mother_id = NA, father_id = NA,
                          partner = NA, children = vector(mode = "character"),
                          gender = NA, profession = NA, alive = TRUE,
                          health = 100, latitude = 0, longitude = 0) {
      super$initialize(identifier, first_name, last_name, age, mother_id,
                       father_id, partner, children, gender, profession,
                       alive, health)
      self$latitude <- latitude
      self$longitude <- longitude
    },

    as_table = function() {
      data.frame(
        age = self$age,
        alive = self$alive,
        father_id = self$father_id,
        first_name = self$first_name,
        gender = self$gender,
        health = self$health,
        identifier = self$identifier,
        last_name = self$last_name,
        mother_id = self$mother_id,
        partner = self$partner,
        profession = self$profession,
        latitude = self$latitude,
        longitude = self$longitude
      )
    }
  )
)
```

## Initial condition

Create agents from the new class with `gps_agent$new()`.

```r
initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  walker <- gps_agent$new(first_name = "Lewis", latitude = 33.8785, longitude = -118.0435)
  agent_mgr$add_agent(walker)
}
```

## Model

```r
random_walk <- function(current_state, previous_state, model_data,
                        agent_mgr, resource_mgr, village_mgr) {
  for (walker in agent_mgr$get_living_agents()) {
    walker$latitude <- walker$latitude + rnorm(1, sd = 0.002)
    walker$longitude <- walker$longitude + rnorm(1, sd = 0.002)
  }
}
```

## Run

Pass the class as the fourth argument to `village$new()`, so the village uses it to build its output tables.

```r
set.seed(3)
long_beach <- village$new("long_beach", initial_condition, random_walk, gps_agent)
simulation$new(500, list(long_beach))$run_model()
```

## Analyse

The new columns appear in `agents.csv` like the built-in ones.

```r
path <- read.csv("results/long_beach/agents.csv")
plot(path$longitude, path$latitude, type = "l", asp = 1, lwd = 1.5,
     col = "#2266b8", panel.first = grid(), main = "The walk from the pier",
     xlab = "", ylab = "")
points(path$longitude[1], path$latitude[1], pch = 19, cex = 1.5, col = "grey40")
points(tail(path$longitude, 1), tail(path$latitude, 1), pch = 19, cex = 1.5,
       col = "#d1495b")
legend("topright", c("start", "end"), pch = 19, col = c("grey40", "#d1495b"),
       bty = "n")
```

To draw the walk on a map, install the leaflet package and pass the same data frame to it.

```r norun
library(leaflet)
leaflet(path) |>
  addTiles() |>
  addPolylines(lng = ~longitude, lat = ~latitude)
```

## Try changing

- Keep walkers inside a bounding box by reflecting them when they step outside it.
- Resources can be subclassed the same way, for example to give a field a location and a crop type.
