import { defineConfig } from "astro/config";

// SITE_URL and BASE_PATH are set by the deploy workflow.
// Locally they are empty, so the site is served from "/".
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  base: process.env.BASE_PATH || "/",
});
