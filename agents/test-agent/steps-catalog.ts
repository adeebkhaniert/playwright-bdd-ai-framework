// Every step sentence the framework knows, read straight from the step files.
// The test agent uses this list so it writes features with steps that already exist,
// and "npm run steps" prints it for you.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../../framework.config.ts";

// arg: what the step takes below it: a table (| a | b |), a docstring (""" ... """), or nothing
export type StepInfo = { keyword: string; text: string; file: string; arg?: "table" | "docstring" };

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
    for (const match of code.matchAll(/\b(Given|When|Then)\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*async\s*\(([^)]*)\)/g)) {
      const text = match[2].replace(/\\"/g, '"');
      const arg = /DataTable/.test(match[3]) ? "table" : text.endsWith(":") ? "docstring" : undefined;
      steps.push({ keyword: match[1], text, file: relative(ROOT, file), arg });
    }
  }
  return steps;
}

// The list as text: grouped by file, so you can see which steps work on any API (steps/common) and which are for one area.
export const HOW_TO_READ = `How to write these sentences: {string} = text in double quotes ("like this"), {int} = a whole number,
{word} = one word with no quotes (GET, POST ...). Text in brackets is optional: "item(s)" means write "item" or "items",
never "item(s)".`;

export function stepsAsText(): string {
  const byFile = new Map<string, StepInfo[]>();
  for (const step of listSteps()) byFile.set(step.file, [...(byFile.get(step.file) ?? []), step]);
  return HOW_TO_READ + "\n\n" + [...byFile].map(([file, steps]) => `${file}\n${steps.map((s) => `  ${s.keyword.padEnd(5)} ${s.text}${s.arg === "table" ? "   (a table below it: | field | value |)" : s.arg === "docstring" ? '   (a """ block below it, e.g. JSON)' : ""}`).join("\n")}`).join("\n\n");
}
