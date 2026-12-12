// Runs every model on the site in webR. Each model's run time and the state its initial condition creates are saved
// to src/data/previews. The site shows this state before a visitor runs a model, and uses the run time to fill the
// progress bar while the model runs. The results of each full run are saved to public/recordings, which the home page
// slideshow replays. Run it with `npm run previews`.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { WebR } from "webr";

class PreviewBuilder {
  // A recording larger than this keeps only every nth step, so that the home page downloads less.
  static RECORDING_BYTES = 250_000;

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
    const standalone = `${this.root}/src/models`;
    const files = existsSync(standalone) ? readdirSync(standalone).filter((f) => f.endsWith(".R")) : [];
    for (const file of files) {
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
   * Runs one model in a fresh webR and returns its run time, the results files of a full run and the results files
   * of its initial state.
   * @param {{code: string, devVersion: boolean}} model
   * @returns {Promise<{seconds: number, recording: Record<string, string>, files: Record<string, string>}>} The run
   *   time in seconds, and CSV text keyed by path relative to the working directory.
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
      const recording = await PreviewBuilder.results(webR);
      await webR.evalRVoid('unlink("results", recursive = TRUE)');
      try {
        await shelter.captureR(`pdf(NULL)\n${PreviewBuilder.INITIAL_STATE}\n${model.code}`, { captureGraphics: false });
      } catch {
        // The analysis code after run_model can fail on a single step. The initial state is already written by then.
      }
      await shelter.purge();
      return { seconds, recording, files: await PreviewBuilder.results(webR) };
    } finally {
      webR.close();
    }
  }

  /**
   * Reads every CSV file in the results folder of a webR session.
   * @param {WebR} webR
   * @returns {Promise<Record<string, string>>} CSV text keyed by path relative to the working directory.
   */
  static async results(webR) {
    const listing = await webR.evalRString(
      'paste(list.files("results", "\\\\.csv$", recursive = TRUE, full.names = TRUE), collapse = "\\n")',
    );
    const files = {};
    for (const path of listing.split("\n").filter(Boolean)) {
      files[path] = new TextDecoder().decode(await webR.FS.readFile(`/home/web_user/${path}`));
    }
    return files;
  }

  /**
   * Splits a CSV line into its values, keeping quoted commas and the quotes themselves inside their value.
   * @param {string} line
   * @returns {string[]}
   */
  static values(line) {
    const values = [];
    let value = "";
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      if (ch === "," && !quoted) {
        values.push(value);
        value = "";
      } else {
        value += ch;
      }
    }
    values.push(value);
    return values;
  }

  /**
   * Removes the columns whose values are all NA, and shortens every UUID to its first eight characters. The UUIDs are
   * shortened the same way in every file, so an agent identifier still matches where it is used as a resource name.
   * @param {Record<string, string>} files CSV text keyed by path.
   * @returns {Record<string, string>}
   */
  static compact(files) {
    const compacted = {};
    for (const [path, text] of Object.entries(files)) {
      const short = text.replace(/\b([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "$1");
      const rows = short
        .split("\n")
        .filter(Boolean)
        .map((line) => PreviewBuilder.values(line));
      const keep = rows[0].map((_, i) => rows.slice(1).some((row) => row[i] !== "NA"));
      compacted[path] = `${rows.map((row) => row.filter((_, i) => keep[i]).join(",")).join("\n")}\n`;
    }
    return compacted;
  }

  /**
   * Keeps every nth step of the results files, with n chosen so that the files total about RECORDING_BYTES, plus the
   * last step.
   * @param {Record<string, string>} files CSV text keyed by path.
   * @returns {Record<string, string>}
   */
  static thin(files) {
    const bytes = Object.values(files).reduce((sum, text) => sum + text.length, 0);
    const every = Math.ceil(bytes / PreviewBuilder.RECORDING_BYTES);
    if (every <= 1) return files;
    const thinned = {};
    for (const [path, text] of Object.entries(files)) {
      const [header, ...rows] = text.split("\n").filter(Boolean);
      const column = PreviewBuilder.values(header).indexOf("step");
      const steps = rows.map((row) => Number(PreviewBuilder.values(row)[column]));
      const last = Math.max(...steps);
      const kept = rows.filter((_row, i) => steps[i] % every === 0 || steps[i] === last);
      thinned[path] = `${[header, ...kept].join("\n")}\n`;
    }
    return thinned;
  }

  async build() {
    mkdirSync(`${this.root}/public/recordings`, { recursive: true });
    for (const [name, model] of this.models()) {
      const { seconds, recording, files } = await this.initialState(model);
      writeFileSync(`${this.root}/src/data/previews/${name}.json`, `${JSON.stringify({ seconds, files }, null, 2)}\n`);
      const thinned = PreviewBuilder.thin(PreviewBuilder.compact(recording));
      writeFileSync(`${this.root}/public/recordings/${name}.json`, JSON.stringify(thinned));
      const kb = Math.round(JSON.stringify(thinned).length / 1000);
      console.log(`${name}: ${seconds}s, ${Object.keys(files).length} files, recording ${kb} kB`);
    }
  }
}

await new PreviewBuilder(new URL("..", import.meta.url).pathname.replace(/\/$/, "")).build();
