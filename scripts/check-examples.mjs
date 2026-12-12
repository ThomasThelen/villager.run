// Runs the R code of every example page, and the home page model, with the villager installed in the local R
// library. Each model runs in its own R process and its own temporary directory, so results folders don't collide.
// Exits with status 1 if any model fails. Run it with `npm run examples`.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runnableCode } from "../src/scripts/example-code.ts";

class ExampleChecker {
  static EXAMPLES = "src/pages/examples";
  static HOME_MODEL = "src/data/home-model.R";

  /**
   * Returns the name and R code of every model on the site.
   * @returns {{ name: string, code: string }[]}
   */
  models() {
    const examples = readdirSync(ExampleChecker.EXAMPLES)
      .filter((file) => file.endsWith(".md"))
      .map((file) => ({
        name: file.replace(/\.md$/, ""),
        code: runnableCode(readFileSync(join(ExampleChecker.EXAMPLES, file), "utf8")),
      }));
    return [{ name: "home", code: readFileSync(ExampleChecker.HOME_MODEL, "utf8") }, ...examples];
  }

  /**
   * Runs one model in a new R process and returns whether it finished without an error.
   * @param {{ name: string, code: string }} model
   * @returns {boolean}
   */
  run(model) {
    const directory = mkdtempSync(join(tmpdir(), `example-${model.name}-`));
    const script = join(directory, "model.R");
    // pdf(NULL) sends plots to a null device, so plotting code runs without a display.
    writeFileSync(script, `pdf(NULL)\n${model.code}\n`);
    const result = spawnSync("Rscript", [script], { cwd: directory, encoding: "utf8" });
    rmSync(directory, { recursive: true, force: true });
    if (result.status === 0) {
      console.log(`ok      ${model.name}`);
      return true;
    }
    console.log(`failed  ${model.name}`);
    console.log((result.stderr || result.error?.message || "").trim());
    return false;
  }

  /**
   * Runs every model and sets the exit status to 1 if any failed.
   */
  main() {
    const failed = this.models().filter((model) => !this.run(model));
    if (failed.length > 0) {
      console.log(`\n${failed.length} model(s) failed: ${failed.map((model) => model.name).join(", ")}`);
      process.exitCode = 1;
    }
  }
}

new ExampleChecker().main();
