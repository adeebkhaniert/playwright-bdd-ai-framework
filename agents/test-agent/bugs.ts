// bugs.md, written by code in one fixed format, so every bug can be reproduced by anyone,
// and the date is the real date of the run (an AI writes dates it never saw).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../../framework.config.ts";

export const BUGS_FILE = join(ROOT, "bugs.md");
const HEADER = "# Known bugs\n\nBugs the tests found. Each one is linked to a scenario tagged `@fail @bug-N`, which expects the\ndocumented behaviour and is expected to fail until the bug is fixed.\n";

export function bugNumbers(): number[] {
  if (!existsSync(BUGS_FILE)) return [];
  return [...readFileSync(BUGS_FILE, "utf8").matchAll(/^## Bug (\d+):/gm)].map((m) => Number(m[1]));
}

export type Bug = {
  title: string;
  kind: "docs mismatch" | "API bug";
  endpoint: string;
  docs_say: string;                 // what the card / Swagger file says, quoted
  steps: string;
  expected: string;
  actual: string;                   // what the API really did: status and body
  feature: string;                  // features/... file of the scenario
  scenario: string;                 // the scenario's name
};

// Your computer's date (not UTC), as you'd write it: 2026-12-09
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// Bug number -> its endpoint ("- Endpoint: PUT /carts/{cartId}/product/quantity")
export function bugEndpoints(): Map<number, string> {
  const out = new Map<number, string>();
  if (!existsSync(BUGS_FILE)) return out;
  for (const block of readFileSync(BUGS_FILE, "utf8").split(/^## /m)) {
    const n = block.match(/^Bug (\d+):/)?.[1];
    const e = block.match(/^- Endpoint: (.+)$/m)?.[1];
    if (n && e) out.set(Number(n), e.trim());
  }
  return out;
}

// Adds the bug and returns its number. The scenario must then be tagged @fail @bug-N.
export function addBug(bug: Bug): number {
  const n = Math.max(0, ...bugNumbers()) + 1;
  const text = existsSync(BUGS_FILE) ? readFileSync(BUGS_FILE, "utf8") : HEADER;
  const lines = [
    `## Bug ${n}: ${bug.title.trim()}`,
    `- Kind: ${bug.kind}`,
    `- Endpoint: ${bug.endpoint}`,
    `- Swagger file says: ${bug.docs_say.trim()}`,
    `- Steps: ${bug.steps.trim().split("\n").map((l) => l.trim()).filter(Boolean).join("\n  ")}`,
    `- Expected: ${bug.expected.trim()}`,
    `- Actual: ${bug.actual.trim()}`,
    `- Test: Scenario "${bug.scenario.trim()}" in \`${bug.feature.trim()}\`, tagged \`@fail @bug-${n}\``,
    ...(bug.kind === "docs mismatch" ? ["- Decision needed: fix the docs or the API"] : []),
    `- Found: ${today()}, by a test run against the API`,
  ];
  writeFileSync(BUGS_FILE, text.replace(/\s*$/, "\n\n") + lines.join("\n") + "\n");
  return n;
}

// The "Test:" line of each bug, kept true by code: the scenario that really carries @bug-N, and its file.
// (An agent may write the bug first and move the check to its own scenario afterwards.)
export function syncBugTests(features: { path: string; text: string }[]): string[] {
  if (!existsSync(BUGS_FILE)) return [];
  let text = readFileSync(BUGS_FILE, "utf8");
  const changed: string[] = [];
  for (const { path, text: feature } of features) {
    let tags: string[] = [];
    for (const line of feature.split("\n")) {
      const t = line.trim();
      if (t.startsWith("@")) { tags.push(...t.split(/\s+/)); continue; }
      const title = t.match(/^Scenario(?: Outline)?:\s*(.+)$/);
      if (title) {
        for (const tag of tags.filter((x) => /^@bug-\d+$/.test(x))) {
          const n = tag.slice(5);
          const line = `- Test: Scenario "${title[1].trim()}" in \`${path}\`, tagged \`@fail @bug-${n}\``;
          const re = new RegExp(`(## Bug ${n}:[\\s\\S]*?)^- Test: .*$`, "m");
          if (re.test(text) && !text.includes(line)) { text = text.replace(re, `$1${line}`); changed.push(`Bug ${n}`); }
        }
      }
      if (t && !t.startsWith("@") && !t.startsWith("#")) tags = [];
    }
  }
  if (changed.length) writeFileSync(BUGS_FILE, text);
  return changed;
}

// A bug this run wrote, but that no scenario carries any more (the agent found its test was wrong):
// take it out again, so bugs.md only holds bugs a test still shows.
export function dropUntestedBugs(numbers: number[], features: string[]): number[] {
  if (!numbers.length || !existsSync(BUGS_FILE)) return [];
  const tagged = new Set(features.flatMap((f) => [...f.matchAll(/@bug-(\d+)\b/g)].map((m) => Number(m[1]))));
  const gone = numbers.filter((n) => !tagged.has(n));
  if (!gone.length) return [];
  let text = readFileSync(BUGS_FILE, "utf8");
  for (const n of gone) text = text.replace(new RegExp(`^## Bug ${n}:[\\s\\S]*?(?=^## Bug \\d+:|(?![\\s\\S]))`, "m"), "");
  writeFileSync(BUGS_FILE, text.replace(/\n{3,}/g, "\n\n").replace(/\n*$/, "\n"));
  return gone;
}
