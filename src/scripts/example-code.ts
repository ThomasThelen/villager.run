/**
 * Returns the R code that the runner of an example page runs: every R code block of the page's Markdown, except
 * those whose fence is marked "norun", joined in order.
 * @param markdown The Markdown source of the example page.
 */
export function runnableCode(markdown: string): string {
  return [...markdown.matchAll(/^```r([^\n]*)\n([\s\S]*?)^```/gm)]
    .filter((block) => !block[1].includes("norun"))
    .map((block) => block[2])
    .join("\n");
}
