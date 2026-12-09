---
layout: ../../layouts/Example.astro
slug: wealth-exchange
---

## The idea

This is a classic agent-based economics model. Fifty agents each start with $10. Every step, each agent that has money gives $1 to another agent chosen at random. No agent is better at trading than any other, yet the even starting distribution becomes unequal. A few agents end up rich and many end up with little or nothing.

## Initial condition

Each agent gets a wallet. The wallet is a resource whose `name` is the agent's identifier, so the model can find any agent's money with `get_resource()`.

```r
library(villager)

initial_condition <- function(current_state, model_data, agent_mgr, resource_mgr) {
  for (i in 1:50) {
    person <- agent$new()
    agent_mgr$add_agent(person)
    resource_mgr$add_resource(resource$new(name = person$identifier, quantity = 10))
  }
}
```

## Model

```r
exchange <- function(current_state, previous_state, model_data,
                     agent_mgr, resource_mgr, village_mgr) {
  people <- agent_mgr$get_living_agents()
  for (giver in people) {
    wallet <- resource_mgr$get_resource(giver$identifier)
    if (wallet$quantity > 0) {
      receiver <- people[[sample(length(people), 1)]]
      receiver_wallet <- resource_mgr$get_resource(receiver$identifier)
      wallet$quantity <- wallet$quantity - 1
      receiver_wallet$quantity <- receiver_wallet$quantity + 1
    }
  }
}
```

The total amount of money never changes. Only who holds it changes.

## Run

```r
set.seed(7)
market <- village$new("market", initial_condition, exchange)
simulation$new(200, list(market))$run_model()
```

## Analyse

`resources.csv` has one row per wallet per step. Keep the rows for the last step to get the final distribution.

```r
wallets <- read.csv("results/market/resources.csv")
final <- wallets[wallets$step == max(wallets$step), ]

counts <- table(factor(final$quantity, levels = 0:max(final$quantity)))
barplot(counts, col = "#2266b8", border = NA, space = 0.1,
        main = "Wealth after the last trade", xlab = "Wealth ($)",
        ylab = "Agents")
```

The distribution is skewed, with many agents at or near zero and a long tail of richer agents. It is close to the exponential (Boltzmann–Gibbs) distribution that statistical physics predicts for this kind of random exchange.

To follow one agent's wealth over time, filter on its wallet name.

```r
first_wallet <- wallets[wallets$name == wallets$name[1], ]
plot(first_wallet$step, first_wallet$quantity, type = "l", lwd = 2,
     col = "#2266b8", panel.first = grid(), main = "One agent's wealth",
     xlab = "Step", ylab = "Wealth ($)")
```

## Try changing

- Let agents only trade with a neighbour by giving them a position. See [Agents with locations](/examples/custom-agents/).
- Add a tax that takes a share from the richest agents and splits it among everyone else, then compare the distributions.
