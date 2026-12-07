// npm run check   — test the chatbot on YOUR API.
// Write your own questions in agents/chatbot/my-checks.json (copy my-checks.example.json next to it to start):
//   "search": a question and the endpoint that must be in the top cards
//   "traps":  questions your API does NOT cover; the chatbot must say it can't find them
import { existsSync, readFileSync } from "node:fs";
import { search } from "../rag/search.ts";
import { reply, REFUSAL } from "./rag.ts";

const file = process.argv[2] ?? "agents/chatbot/my-checks.json";
if (!existsSync(file)) {
  console.error(`No ${file} yet. Copy agents/chatbot/my-checks.example.json to ${file} and write questions about your API.`);
  process.exit(1);
}
const checks: { search?: { question: string; expect: string }[]; traps?: string[] } = JSON.parse(readFileSync(file, "utf8"));
let passed = 0, failed = 0;

function result(ok: boolean, label: string, detail = "") {
  ok ? passed++ : failed++;
  console.log(`${ok ? "✔" : "✖"} ${label}${ok ? "" : `\n    ${detail}`}`);
}

console.log("Search finds the right card");
for (const { question, expect } of checks.search ?? []) {
  const found = (await search(question)).map((h) => h.endpoint);
  result(found.includes(expect), `${question}  →  ${expect}`, `found: ${found.join(" | ")}`);
}

console.log("\nRefuses what the Swagger file doesn't cover");
for (const question of checks.traps ?? []) {
  try {
    const { answer } = await reply(question);
    const ok = answer.toLowerCase().replace(/’/g, "'").includes(REFUSAL.toLowerCase());
    result(ok, question, `answered: ${answer.slice(0, 200)}`);
  } catch (error: any) {
    result(false, question, `the AI gave an error, so this check couldn't run: ${error.message}`);   // e.g. the model is busy or retired
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
