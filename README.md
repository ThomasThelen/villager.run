# villager.run

The website for the [villager](https://github.com/zizroc/villager) R package. It is a static site built with [Astro](https://astro.build).

## Development

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # writes the static site to dist/
npm run preview   # serves dist/
```


## Deployment

`npm run build` produces plain HTML, CSS and JavaScript in `dist/`, which any static host can serve.

The site is deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`. `public/CNAME` sets the custom domain to villager.run. In the repository settings, Pages must have its source set to "GitHub Actions".
