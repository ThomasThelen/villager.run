library(villager)

# Runs once. Ten villagers and a store of corn.
initial_condition <- function(current_state, model_data,
                              agent_mgr, resource_mgr) {
  for (i in 1:10) {
    agent_mgr$add_agent(agent$new(health = 100))
  }
  corn <- resource$new(name = "corn", quantity = 20)
  resource_mgr$add_resource(corn)
}

# Runs every step. The field grows corn, and each
# villager eats one cob or goes hungry.
eat <- function(current_state, previous_state, model_data,
                agent_mgr, resource_mgr, village_mgr) {
  corn <- resource_mgr$get_resource("corn")
  corn$quantity <- corn$quantity + 8
  for (person in agent_mgr$get_living_agents()) {
    if (corn$quantity > 0) {
      corn$quantity <- corn$quantity - 1
    } else {
      person$health <- person$health - 10
    }
  }
}

farm <- village$new("farm", initial_condition, eat)
simulation$new(30, list(farm))$run_model()
