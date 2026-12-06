// npm run summary — turn reports/results.json into a short summary: how many passed, failed, known bugs, flaky, skipped,
// and which scenarios failed. In GitHub Actions it goes on the run's summary page; on your computer it prints here.
// It needs no AI and no key, so it runs after every pipeline run.
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../framework.config.ts";

const REPORT = join(ROOT, "reports/results.json");
if (!existsSync(REPORT)) { console.log("No reports/results.json: the tests didn't run. Look at the step above for the error."); process.exit(0); }

type Row = { feature: string; title: string; tags: string[] };
const groups = { passed: [] as Row[], knownBugs: [] as Row[], failed: [] as Row[], bugFixed: [] as Row[], flaky: [] as Row[], skipped: [] as Row[] };

function collect(suite: any) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      const row = { feature: "features/" + String(spec.file).replace(/\.spec\.js$/, ""), title: spec.title, tags: spec.tags ?? [] };
      const knownBug = (test.annotations ?? []).some((a: any) => a.type === "fail");   // tagged @fail in the feature file
      if (test.status === "skipped") groups.skipped.push(row);
      else if (test.status === "flaky") groups.flaky.push(row);
      else if (test.status === "expected") (knownBug ? groups.knownBugs : groups.passed).push(row);
      else (knownBug ? groups.bugFixed : groups.failed).push(row);              // "unexpected"
    }
  }
  for (const child of suite.suites ?? []) collect(child);
}
for (const suite of JSON.parse(readFileSync(REPORT, "utf8")).suites) collect(suite);

const list = (rows: Row[]) => rows.map((r) => `- ${r.title} (\`${r.feature}\`${r.tags.length ? " " + r.tags.map((t) => "@" + t.replace(/^@/, "")).join(" ") : ""})`).join("\n");
const ok = groups.failed.length === 0 && groups.bugFixed.length === 0;

let text = `## Test summary ${ok ? "✅" : "❌"}

| Passed | Failed | Known bugs (@fail) | Flaky | Skipped |
|---:|---:|---:|---:|---:|
| ${groups.passed.length} | ${groups.failed.length + groups.bugFixed.length} | ${groups.knownBugs.length} | ${groups.flaky.length} | ${groups.skipped.length} |
`;
if (groups.failed.length) text += `\n### Failed\n${list(groups.failed)}\n`;
if (groups.bugFixed.length) text += `\n### Known bug no longer fails: is it fixed?\nCheck by hand. If it's fixed, remove @fail from the scenario and update bugs.md.\n${list(groups.bugFixed)}\n`;
if (groups.flaky.length) text += `\n### Flaky (failed, then passed on retry)\n${list(groups.flaky)}\n`;
text += `\nThe full report is in the "reports" artifact of this run (reports/html and reports/cucumber.html).\n`;

console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
