# villager.run

The website for the [villager](https://github.com/zizroc/villager) R package. It is a static site built with [Astro](https://astro.build).

## Development

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # writes the static site to dist/
npm run preview   # serves dist/
```

## Checks

Pull requests run these checks in `.github/workflows/ci.yml`. Each can also be run locally.

```sh
npm run check          # type checks the Astro components and TypeScript
npm run lint           # ESLint
npm run format:check   # Prettier. npm run format rewrites the files
npm run examples       # runs every example model with the villager in the local R library
```

`npm run examples` runs the same R code that visitors run on each example page, and the home page model in `src/data/home-model.R`, so it needs R and the CRAN release of villager. The CI workflow also checks the links between pages of the built site, and `.github/workflows/links.yml` checks every external link each Monday.

## Deployment

`npm run build` produces plain HTML, CSS and JavaScript in `dist/`, which any static host can serve.

The site is deployed to GitHub Pages by `.github/workflows/ci.yml` on every push to `main`, after the checks pass. `public/CNAME` sets the custom domain to villager.run. In the repository settings, Pages must have its source set to "GitHub Actions".
