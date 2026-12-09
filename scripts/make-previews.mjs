// Runs every model on the site in webR and saves its run time and the state its initial condition creates to
// src/data/previews. The site shows this state before a visitor runs a model, and uses the run time to fill the
// progress bar while the model runs. Run it with `npm run previews`.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { WebR } from "webr";

class PreviewBuilder {
  static UNIVERSE = 'c("https://zizroc.r-universe.dev", "https://repo.r-wasm.org")';

  // Replaces villager's simulation class with one whose run_model only runs each village's initial condition and
  // writes the resulting state as step 0. villager itself does not write step 0.
  // The CRAN release keeps the villages in a field called villages, and the development version in a village manager.
  static INITIAL_STATE = `simulation <- R6::R6Class("initial_state_simulation",
    inherit = villager::simulation,
    public = list(run_model = function() {
      villages <- if (inherits(self$village_mgr, "R6")) self$village_mgr$get_villages() else self$villages
      for (v in villages) {
        v$set_initial_state()
        state <- v$current_state
        if (nrow(state$agent_states) > 0) state$agent_states$step <- 0
        if (nrow(state$resource_states) > 0) state$resource_states$step <- 0
        self$writer$write(state, v$name)
      }
    })
  )`;

  /**
   * @param {string} root The site directory.
   */
  constructor(root) {
    this.root = root;
  }

  /**
   * Returns the R code of every model, keyed by preview name.
   * @returns {Map<string, {code: string, devVersion: boolean}>}
   */
  models() {
    const models = new Map();
    for (const file of readdirSync(`${this.root}/src/models`).filter((f) => f.endsWith(".R"))) {
      const code = readFileSync(`${this.root}/src/models/${file}`, "utf8");
      models.set(file.replace(/\.R$/, ""), { code, devVersion: false });
    }
    const dir = `${this.root}/src/pages/examples`;
    const site = readFileSync(`${this.root}/src/data/site.ts`, "utf8");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const slug = file.replace(/\.md$/, "");
      const markdown = readFileSync(`${dir}/${file}`, "utf8");
      const code = [...markdown.matchAll(/^```r([^\n]*)\n([\s\S]*?)^```/gm)]
        .filter((block) => !block[1].includes("norun"))
        .map((block) => block[2])
        .join("\n");
      const entry = site.slice(site.indexOf(`slug: "${slug}"`));
      const devVersion = /devOnly: true/.test(entry.slice(0, entry.indexOf("}")));
      models.set(slug, { code, devVersion });
    }
    return models;
  }

  /**
   * Runs one model in a fresh webR and returns its run time and the results files of its initial state.
   * @param {{code: string, devVersion: boolean}} model
   * @returns {Promise<{seconds: number, files: Record<string, string>}>} The run time in seconds, and CSV text keyed
   *   by path relative to the working directory.
   */
  async initialState(model) {
    const webR = new WebR();
    await webR.init();
    try {
      if (model.devVersion) {
        await webR.evalRVoid(`webr::install("villager", repos = ${PreviewBuilder.UNIVERSE}, quiet = TRUE)`);
      } else {
        await webR.installPackages(["villager"], { quiet: true });
      }
      const shelter = await new webR.Shelter();
      const startedAt = performance.now();
      await shelter.captureR(`pdf(NULL)\n${model.code}`, { captureGraphics: false });
      const seconds = Math.round((performance.now() - startedAt) / 100) / 10;
      await webR.evalRVoid('unlink("results", recursive = TRUE)');
      try {
        await shelter.captureR(`pdf(NULL)\n${PreviewBuilder.INITIAL_STATE}\n${model.code}`, { captureGraphics: false });
      } catch {
        // The analysis code after run_model can fail on a single step. The initial state is already written by then.
      }
      await shelter.purge();
      const listing = await webR.evalRString(
        'paste(list.files("results", "\\\\.csv$", recursive = TRUE, full.names = TRUE), collapse = "\\n")',
      );
      const files = {};
      for (const path of listing.split("\n").filter(Boolean)) {
        files[path] = new TextDecoder().decode(await webR.FS.readFile(`/home/web_user/${path}`));
      }
      return { seconds, files };
    } finally {
      webR.close();
    }
  }

  async build() {
    for (const [name, model] of this.models()) {
      const preview = await this.initialState(model);
      writeFileSync(`${this.root}/src/data/previews/${name}.json`, `${JSON.stringify(preview, null, 2)}\n`);
      console.log(`${name}: ${preview.seconds}s, ${Object.keys(preview.files).length} files`);
    }
  }
}

await new PreviewBuilder(new URL("..", import.meta.url).pathname.replace(/\/$/, "")).build();
