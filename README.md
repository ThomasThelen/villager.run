# villager.run

The website for the [villager](https://github.com/zizroc/villager) R package. It is a static site built with [Astro](https://astro.build).

## Development

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # writes the static site to dist/
npm run preview   # serves dist/
```

## Layout

| Path | Contents |
| --- | --- |
| `src/pages/index.astro` | Landing page |
| `src/pages/get-started.md` | Installation and the main concepts |
| `src/pages/examples/*.md` | One page per example model |
| `src/pages/cite.astro` | Citation formats |
| `src/data/site.ts` | Links, the citation text and the list of examples |
| `src/components/HeroSim.astro` | Animation on the landing page |

The model on the landing page runs in the visitor's browser with [webR](https://docs.r-wasm.org/webr/latest/) (`src/components/RunnableModel.astro`). webR is loaded from `webr.r-wasm.org` only when the visitor presses Run, and villager is installed from the webR package repository, which builds the CRAN release. The `webr` version in `package.json` sets the CDN version, so update it to pick up newer builds of R.

To add an example, create `src/pages/examples/<slug>.md` with `layout: ../../layouts/Example.astro` and `slug: <slug>` in its frontmatter, and add an entry with the same slug to `examples` in `src/data/site.ts`.

The R code on every page should run against the CRAN release of villager. Examples marked `devOnly` in `src/data/site.ts` need the development version.

## Deployment

`npm run build` produces plain HTML, CSS and JavaScript in `dist/`, which any static host can serve.

The site is deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`. `public/CNAME` sets the custom domain to villager.run. In the repository settings, Pages must have its source set to "GitHub Actions".
