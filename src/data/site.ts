export const links = {
  github: "https://github.com/zizroc/villager",
  issues: "https://github.com/zizroc/villager/issues",
  cran: "https://cran.r-project.org/package=villager",
  manual: "https://cran.r-project.org/web/packages/villager/villager.pdf",
  paper: "https://joss.theoj.org/papers/10.21105/joss.04562",
  doi: "https://doi.org/10.21105/joss.04562",
};

export const citation = {
  text: "Thelen, T., Thomson, M., Aldana, G., & Gonzalez, T. (2022). villager: A framework for designing and executing agent-based models in R. Journal of Open Source Software, 7(79), 4562. https://doi.org/10.21105/joss.04562",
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

const authors = [
  { "@type": "Person", givenName: "Thomas", familyName: "Thelen" },
  { "@type": "Person", givenName: "Marcus", familyName: "Thomson" },
  { "@type": "Person", givenName: "Gerardo", familyName: "Aldana" },
  { "@type": "Person", givenName: "Toni", familyName: "Gonzalez" },
];

const paper = {
  "@type": "ScholarlyArticle",
  "@id": links.doi,
  headline: "villager: A framework for designing and executing agent-based models in R",
  author: authors,
  datePublished: "2022-11-10",
  sameAs: links.paper,
  isPartOf: {
    "@type": "PublicationIssue",
    issueNumber: "79",
    isPartOf: {
      "@type": "PublicationVolume",
      volumeNumber: "7",
      isPartOf: { "@type": "Periodical", name: "Journal of Open Source Software", issn: "2475-9066" },
    },
  },
  pagination: "4562",
};

/** Schema.org descriptions of the package and its paper, written into pages as JSON-LD. */
export const structuredData = {
  package: {
    "@context": "https://schema.org",
    "@type": "SoftwareSourceCode",
    name: "villager",
    description:
      "An open-source R package for building and running agent-based models, with agents, resources and model logic written as plain R functions.",
    url: "https://villager.run/",
    codeRepository: links.github,
    programmingLanguage: { "@type": "ComputerLanguage", name: "R" },
    runtimePlatform: "R",
    license: "https://spdx.org/licenses/MIT.html",
    author: authors,
    sameAs: [links.cran, links.github],
    citation: paper,
    keywords: ["agent-based modeling", "agent-based model", "simulation", "R package"],
  },
  paper: {
    "@context": "https://schema.org",
    ...paper,
    about: { "@type": "SoftwareSourceCode", name: "villager", url: "https://villager.run/" },
  },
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
    title: "Carrying capacity model",
    animation: "villages",
    summary:
      "A village eats from a shared corn store. When the harvest can't feed everyone, health drops and the population settles at what the land supports.",
  },
  {
    slug: "population-growth",
    title: "Population growth model",
    animation: "villages",
    summary:
      "A birth and death model. Agents are created and removed while the simulation runs, with two born on even days and one dying on odd days.",
  },
  {
    slug: "wealth-exchange",
    title: "Boltzmann wealth model",
    animation: "wealth",
    summary:
      "The random wealth exchange model. Everyone starts with $10 and gives $1 to a random neighbour each step, and equal starting wealth turns into a skewed distribution.",
  },
  {
    slug: "custom-agents",
    title: "Random walk with custom agents",
    animation: "path",
    summary: "Subclass the agent class to add latitude and longitude, then track a random walk across a map.",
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
    title: "Schelling's segregation model",
    animation: "grid",
    summary:
      "Schelling's classic model with villagers in blue and orange hats. Mild preferences about neighbours sort the village into blocks.",
  },
  {
    slug: "epidemic",
    title: "SIRS epidemic model",
    animation: "grid",
    summary:
      "An agent-based susceptible-infected-recovered model. An illness spreads between neighbours, and immunity wears off, so it comes back in waves.",
  },
];
