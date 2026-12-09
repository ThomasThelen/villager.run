export const links = {
  github: "https://github.com/zizroc/villager",
  issues: "https://github.com/zizroc/villager/issues",
  cran: "https://cran.r-project.org/package=villager",
  manual: "https://cran.r-project.org/web/packages/villager/villager.pdf",
  paper: "https://joss.theoj.org/papers/10.21105/joss.04562",
  doi: "https://doi.org/10.21105/joss.04562",
};

export const citation = {
  text:
    "Thelen, T., Thomson, M., Aldana, G., & Gonzalez, T. (2022). villager: A framework for designing and executing agent-based models in R. Journal of Open Source Software, 7(79), 4562. https://doi.org/10.21105/joss.04562",
  bibtex: `@article{thelen2022villager,
  title   = {{villager}: A framework for designing and executing agent-based models in {R}},
  author  = {Thelen, Thomas and Thomson, Marcus and Aldana, Gerardo and Gonzalez, Toni},
  journal = {Journal of Open Source Software},
  year    = {2022},
  volume  = {7},
  number  = {79},
  pages   = {4562},
  doi     = {10.21105/joss.04562}
}`,
};

export interface ExampleSummary {
  slug: string;
  title: string;
  summary: string;
  devOnly?: boolean;
  animation: "villages" | "wealth" | "path" | "grid";
}

export const examples: ExampleSummary[] = [
  {
    slug: "carrying-capacity",
    title: "Carrying capacity",
    animation: "villages",
    summary:
      "A village eats from a shared corn store. When the harvest can't feed everyone, health drops and the population settles at what the land supports.",
  },
  {
    slug: "population-growth",
    title: "Births and deaths",
    animation: "villages",
    summary:
      "Agents are created and removed while the simulation runs. Two are born on even days and one dies on odd days.",
  },
  {
    slug: "wealth-exchange",
    title: "Wealth exchange",
    animation: "wealth",
    summary:
      "Everyone starts with $10 and gives $1 to a random neighbour each step. Equal starting wealth turns into a skewed distribution.",
  },
  {
    slug: "custom-agents",
    title: "Agents with locations",
    animation: "path",
    summary:
      "Subclass the agent class to add latitude and longitude, then track a random walk across a map.",
  },
  {
    slug: "migration",
    title: "Migration between villages",
    animation: "villages",
    summary:
      "Two villages exchange residents. Each village runs its own model and moves agents through the village manager.",
    devOnly: true,
  },
  {
    slug: "segregation",
    title: "Segregation by hat colour",
    animation: "grid",
    summary:
      "Schelling's classic model with villagers in blue and orange hats. Mild preferences about neighbours sort the village into blocks.",
  },
];
