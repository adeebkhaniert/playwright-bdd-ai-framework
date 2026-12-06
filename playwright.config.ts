// Playwright's settings. playwright-bdd turns every .feature file into a Playwright test file (in .features-gen/),
// so we keep everything Playwright gives us: fixtures, parallel runs, retries, the HTML report, the trace viewer.
import { defineConfig } from "@playwright/test";
import { defineBddConfig, cucumberReporter } from "playwright-bdd";
import { settings } from "./framework.config.ts";

const testDir = defineBddConfig({
  features: "features/**/*.feature",
  steps: ["steps/**/*.ts", "src/fixtures/index.ts", "src/hooks/index.ts"],
  featuresRoot: "features",
  missingSteps: "fail-on-gen",                // a sentence with no step fails at once, before anything runs
});

export default defineConfig({
  testDir,
  outputDir: "test-results",
  forbidOnly: settings.ci,                    // in CI, a forgotten @only fails the run instead of skipping everything else
  retries: settings.ci ? 1 : 0,               // one retry in CI only; a test that passes on retry is marked "flaky" in the report
  reporter: [
    ["list"],
    ...(settings.ci ? [["github"] as const] : []),
    ["html", { outputFolder: "reports/html", open: "never" }],
    cucumberReporter("html", { outputFile: "reports/cucumber.html" }),
    ["json", { outputFile: "reports/results.json" }],   // read by the CI summary and the AI triage note
  ],
  use: {
    baseURL: settings.baseURL,
    extraHTTPHeaders: settings.headers,
  },
});
