import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://villager.run",
  markdown: {
    shikiConfig: {
      theme: "github-light",
    },
  },
});
