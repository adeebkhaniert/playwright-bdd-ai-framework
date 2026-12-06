// Every step sentence the framework knows, read straight from the step files.
// The test agent uses this list so it writes features with steps that already exist,
// and "npm run steps" prints it for you.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../../framework.config.ts";

export type StepInfo = { keyword: string; text: string; file: string };

function stepFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return stepFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

export function listSteps(): StepInfo[] {
  const steps: StepInfo[] = [];
  for (const file of stepFiles(join(ROOT, "steps"))) {
    const code = readFileSync(file, "utf8");
    for (const match of code.matchAll(/\b(Given|When|Then)\(\s*"((?:[^"\\]|\\.)*)"/g)) {
      steps.push({ keyword: match[1], text: match[2].replace(/\\"/g, '"'), file: relative(ROOT, file) });
    }
  }
  return steps;
}

// The list as text: grouped by file, so you can see which steps work on any API (steps/common) and which are for one area.
export function stepsAsText(): string {
  const byFile = new Map<string, StepInfo[]>();
  for (const step of listSteps()) byFile.set(step.file, [...(byFile.get(step.file) ?? []), step]);
  return [...byFile].map(([file, steps]) => `${file}\n${steps.map((s) => `  ${s.keyword.padEnd(5)} ${s.text}`).join("\n")}`).join("\n\n");
}
