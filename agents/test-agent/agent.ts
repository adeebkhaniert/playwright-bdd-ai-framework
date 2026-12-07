// npm run agent -- "GET /pet/findByTags" "DELETE /pet/{petId}"                 tests for endpoints you name
// npm run agent -- "POST /pet" "corner cases: no name, wrong types, unknown id"      plus what you want covered
// npm run agent -- "End-to-end: add a pet, order it, delete it, check it's gone"    a journey: it finds the endpoints
// An AI agent that adds BDD tests for what you ask. It reads the framework, writes a .feature file
// (and new steps only if it really needs them), runs it, reads the failures and fixes its own mistakes, in a loop.
// It may read and run things alone. Before anything is written, or any request that changes data, it must ask you.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { ROOT, settings } from "../../framework.config.ts";
import { loadSpec } from "../../src/utils/swagger.ts";
import { makeCards } from "../rag/cards.ts";
import { search, loadIndex } from "../rag/search.ts";
import { toolChat, hasAi, type Tool, type ToolResult } from "../ai/index.ts";
import { stepsAsText } from "./steps-catalog.ts";

const MAX_STEPS = 40;                                   // a hard stop, so the agent can never run forever

// ---------------------------------------------------------------- 1. Can we start?
if (!hasAi()) { console.log("No AI set up. Add AI_PROVIDER and AI_API_KEY to your .env file (see .env.example)."); process.exit(1); }
// Each argument is an endpoint ("GET /pet/{petId}") or plain English (what to cover). You can mix them.
const ENDPOINT = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\//i;
const args = process.argv.slice(2).map((a) => a.trim()).filter(Boolean);
const endpoints = args.filter((a) => ENDPOINT.test(a)).map((a) => a.replace(/^\w+/, (m) => m.toUpperCase()));
const task = args.filter((a) => !ENDPOINT.test(a)).join("\n");
if (args.length === 0) {
  console.log(`Tell the agent what to test, e.g.
  npm run agent -- "GET /pet/findByTags"
  npm run agent -- "POST /pet" "corner cases: a pet without a name, an unknown id"
  npm run agent -- "End-to-end: add a pet, order it, delete it, check it's gone"`);
  process.exit(1);
}
// The agent finds endpoints with the same search as the chatbot, so it needs the index from "npm run setup".
try { loadIndex(); } catch (e: any) { console.log(`${e.message}\nThe agent searches your API docs with it.`); process.exit(1); }

// The task: the cards for the endpoints we want tested, made from your Swagger file.
const allCards = makeCards(await loadSpec(settings.spec, settings.specHeader));
const cards = allCards.filter((c) => endpoints.includes(c.endpoint));
if (cards.length !== endpoints.length) {
  const missing = endpoints.filter((e) => !allCards.some((c) => c.endpoint === e));
  console.log(`No card for: ${missing.join(", ")}. Check the spelling, e.g. "GET /pet/findByTags".`);
  process.exit(1);
}

// ---------------------------------------------------------------- 2. The tools
// The AI only sees the name, the description and what to send. The code in runTool decides what really happens.
const tools: Tool[] = [
  { name: "search_api_docs", description: "Search the API documentation (the Swagger file's endpoint cards) by meaning. Use it to find the endpoints for a task; never guess a path.",
    parameters: { type: "object", properties: { question: { type: "string", description: "e.g. add a product to a cart" } }, required: ["question"] } },
  { name: "read_card", description: "Read the full card of one endpoint, e.g. \"POST /carts/{id}\": parameters, request body, responses.",
    parameters: { type: "object", properties: { endpoint: { type: "string" } }, required: ["endpoint"] } },
  { name: "list_steps", description: "List every step sentence the framework already has, grouped by file.",
    parameters: { type: "object", properties: {} } },
  { name: "list_files", description: "List the project's files in one folder, e.g. features, steps, test-data.",
    parameters: { type: "object", properties: { folder: { type: "string" } }, required: ["folder"] } },
  { name: "read_file", description: "Read a file of the project.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "run_feature", description: "Run one feature file and get the results. path is inside features/, e.g. pet/pet-search.feature.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "send_request", description: "Send one request to the API under test, to check something by hand. path is relative, e.g. pet/123.",
    parameters: { type: "object", properties: { method: { type: "string" }, path: { type: "string" }, body: { type: "string", description: "JSON, optional" },
      headers: { type: "string", description: "JSON object of extra headers, optional, e.g. {\"Authorization\": \"Bearer ...\"}" } }, required: ["method", "path"] } },
  { name: "write_file", description: "Create or replace a file: a .feature in features/, a domain step file steps/<area>.steps.ts, a data file in test-data/, or bugs.md. Not schemas/. Send the whole file.",
    parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" }, reason: { type: "string" } }, required: ["path", "content", "reason"] } },
  { name: "finish", description: "Stop, with a short report for the human.",
    parameters: { type: "object", properties: { report: { type: "string" } }, required: ["report"] } },
];

// ---------------------------------------------------------------- 3. The rules of the job
const system = `You are a careful test automation engineer in a Playwright + Cucumber (BDD) project. Your job: add API tests for ${task ? "the human's task" : "the endpoints"} below.
How the project works:
- The API's base URL is ${settings.baseURL}. Paths in steps are added to it, so if the base URL already ends with part of
  a card's path (e.g. /api/v1/), leave that part out: card "GET /api/v1/Users/{id}" with base ".../api/v1/" is "/Users/{id}".
- Tests are .feature files in features/<area>/. Each step sentence is code in steps/. steps/common/ works on any API;
  steps/<area>.steps.ts has business steps for one area. src/ holds the API clients, data readers and helpers.
- Find the endpoints you need with search_api_docs (it searches the API's documentation) and read their cards with read_card.
  Never guess a path or a field: if it's not on a card, it doesn't exist for you.
- First call list_steps, list the files in schemas/, and read one or two features in the same area and bugs.md. Copy their style.
- Before you write anything, write your test plan as plain text: one line per scenario, and where each expectation comes
  from (the card line, or the human's task). The human reads this plan before your files.
- SCHEMA FIRST: the first scenario of your feature checks the response body against the stored schema, tagged @schema:
  "the response matches the schema file "<name>.schema.json"" (or "every item in the response list matches the schema file ..."
  for a list). Schema files are the contract: you may read them, never write or change them. If the right one is missing,
  say so in your report and use "the response matches the "<Name>" schema" (the Swagger file) for now.
- Write ONE new feature file in features/<area>/. Use the steps that already exist. Only if a step is really missing,
  add it to the area's step file (read it first and send the whole file). Never change src/, steps/common/ or the config.
- To use a value from one response in a later request (an id, a token), save it and use {name}: see steps/common/chaining.steps.ts.
- Only expect status codes and fields that are written on a card, or that the human's task asks for.
- Corner cases (an unknown id, a missing or wrong field, a zero or negative number ...): expect the status code the card
  lists for that case (e.g. 404, 422). If the card lists none, send the request by hand, don't assert a guess, and ask
  in your report what the right answer is.
- End-to-end flows: one scenario that follows the whole journey. Save each id or token from its response and use it in
  the next request ({name}), check every step's status, read the result back at the end, and clean up.
- The server is shared: use {random} or {randomId} for new data,
  and clean up everything you create (the "afterwards, clean up with ..." step, or steps that clean up by themselves).
- Run your feature. For every failure, answer three questions: Is the expectation on the card? Is the test data right?
  Does it fail the same way by hand (send_request)?
- If your test is wrong, fix the test. If the API is wrong, add the bug to bugs.md in the same format as the bugs there,
  and tag the scenario @fail @bug-N with a comment line above it, like the features that are already there.
  If the card is unclear, don't guess: say so in your report.
- Never change an expectation just to make a test pass.
- When every scenario passes or is tagged as a known bug, call finish with a short report.

${task ? `The human's task:\n${task}\n\n` : ""}Endpoint cards the human named:
${cards.map((c) => c.text).join("\n\n") || "(none: find them with search_api_docs)"}`;

// ---------------------------------------------------------------- 4. What each tool really does, and who decides
// The agent needs a human to approve its changes. In CI, or with no terminal, there is nobody to say yes, so it doesn't start.
if (!process.stdin.isTTY || settings.ci) {
  console.log("The test agent needs a human to approve what it writes. Run it in a terminal on your computer, not in CI.");
  process.exit(1);
}
const terminal = createInterface({ input: process.stdin, output: process.stdout });

const log = { searched: [] as string[], saved: [] as string[], runs: [] as string[], requests: [] as string[], allowed: [] as string[], refused: [] as string[] };

async function askHuman(question: string): Promise<string | null> {
  const answer = (await terminal.question(`\n  ✋ ${question}\n     Allow? (y / n / n and a reason) > `)).trim();
  if (answer.toLowerCase() === "y") { log.allowed.push(question); return null; }        // null means: allowed
  log.refused.push(question);
  return answer.replace(/^n\s*/i, "") || "The human said no.";                           // anything else: not allowed, and why
}

// What a file write would change: the whole file if it's new, or only the changed lines (a "diff") if it exists.
function preview(file: string, content: string): string {
  if (!existsSync(file)) return content.split("\n").map((l, i) => `     ${String(i + 1).padStart(3)} | ${l}`).join("\n");
  const proposed = join(tmpdir(), "agent-proposed");
  writeFileSync(proposed, content);
  try {
    execSync(`git diff --no-index --no-color -U1 "${file}" "${proposed}"`, { encoding: "utf8" });
    return "     (no changes)";
  } catch (e: any) {
    return String(e.stdout).split("\n").slice(4).map((l) => "     " + l).join("\n");   // git diff exits with 1 when files differ
  }
}

const SKIP = new Set(["node_modules", ".git", ".features-gen", "reports", "test-results", "data"]);
const safe = (path: string) => !path.includes("..") && !/(^|\/)\.env/.test(path) && /^[\w\-./]*$/.test(path) && !path.startsWith("/");

function canWrite(path: string): boolean {
  if (path === "bugs.md") return true;
  if (/^features\/[\w\-/]+\.feature$/.test(path)) return true;
  if (/^steps\/[\w\-]+\.steps\.ts$/.test(path)) return true;                 // a domain step file, not steps/common/
  if (/^test-data\/(?!environments\/)[\w\-/]+\.(json|csv)$/.test(path)) return true;
  return false;
}

const readFiles = new Set<string>();                    // the files the agent has seen in this run
let planWritten = false;                                // set once the AI has written its test plan as text

function listFiles(folder: string): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      if (SKIP.has(entry.name) || entry.name.startsWith(".env")) continue;
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path); else out.push(path);
    }
  };
  walk(folder.replace(/\/+$/, ""));
  return out.join("\n") || "(empty)";
}

async function runTool(name: string, args: Record<string, any>): Promise<string> {
  const path = String(args.path ?? args.folder ?? "").replace(/^\.\//, "");
  if (["list_files", "read_file", "run_feature", "write_file"].includes(name) && !safe(path)) {
    return "Not allowed: that path is outside what you may touch.";
  }

  if (name === "search_api_docs") {
    const hits = await search(String(args.question ?? ""), 5);
    log.searched.push(`"${args.question}" → ${hits[0]?.endpoint ?? "nothing"}`);
    return hits.map((h) => `${h.text}\n(match score ${h.score.toFixed(3)})`).join("\n\n---\n\n");
  }

  if (name === "read_card") {
    const card = allCards.find((c) => c.endpoint === String(args.endpoint ?? "").trim());
    return card ? card.text : `No card for "${args.endpoint}". Use search_api_docs to find the right endpoint.`;
  }

  if (name === "list_steps") return stepsAsText();

  if (name === "list_files") {
    if (!existsSync(join(ROOT, path))) return `No folder called ${path}.`;
    return listFiles(path);
  }

  if (name === "read_file") {
    if (!existsSync(join(ROOT, path))) return `No file called ${path}.`;
    readFiles.add(path);
    return readFileSync(join(ROOT, path), "utf8");
  }

  if (name === "run_feature") {
    const feature = path.replace(/^features\//, "");
    if (!feature.endsWith(".feature") || !existsSync(join(ROOT, "features", feature))) return `No feature called features/${feature}.`;
    let output: string;
    try {
      output = execSync(`npx bddgen && npx playwright test "${feature}" --reporter=list`, { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
    } catch (e: any) {
      output = `${e.stdout ?? ""}${e.stderr ?? ""}`;                         // failing tests: the output is still what we want
    }
    const counts = output.match(/^\s*\d+ (passed|failed|flaky|skipped|did not run).*$/gm)?.map((l) => l.trim()).join(", ");
    log.runs.push(`features/${feature}: ${counts || "did not run (see the output)"}`);
    return output.slice(-6000);
  }

  if (name === "send_request") {
    if (String(args.path).includes("://")) return "Not allowed: only the API under test.";
    const method = String(args.method).toUpperCase();
    let extra: Record<string, string> = {};
    try { extra = args.headers ? JSON.parse(String(args.headers)) : {}; } catch { return "headers must be a JSON object."; }
    if (method !== "GET") {                                                   // anything that changes data: ask first
      const no = await askHuman(`send ${method} ${args.path} ${args.body ?? ""}`.trim());
      if (no) return `Not allowed. The human said: ${no}`;
    }
    const res = await fetch(settings.baseURL + String(args.path).replace(/^\/+/, ""), {
      method, body: args.body,
      headers: { ...settings.headers, ...(args.body ? { "Content-Type": "application/json" } : {}), ...extra },
    });
    log.requests.push(`${method} ${args.path} → ${res.status}`);
    return `HTTP ${res.status}\n${(await res.text()).slice(0, 2000)}`;
  }

  if (name === "write_file") {
    if (path.startsWith("schemas/")) return "Not allowed: schema files are the contract. Only a human changes them.";
    if (!canWrite(path)) return "Not allowed: you may write features/**/*.feature, steps/<area>.steps.ts, test-data/ (json or csv) and bugs.md.";
    // The plan is a rule in the prompt, and models skip it. So the code checks: no plan, no file.
    if (!planWritten) return "Not allowed yet: first write your test plan as plain text (one line per scenario, and where each expectation comes from). Then send the file again.";
    const file = join(ROOT, path);
    if (existsSync(file) && !readFiles.has(path)) {                          // it can't keep what it never read
      return `Not allowed: ${path} already exists and you haven't read it. Read it first, then send the whole file.`;
    }
    console.log(preview(file, String(args.content)));                        // you can't approve what you haven't read
    const no = await askHuman(`write ${path}: ${args.reason}`);
    if (no) return `Not allowed. The human said: ${no}`;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, String(args.content));
    readFiles.add(path);                                                      // it wrote it, so it knows what's in it
    log.saved.push(path);
    return `Saved ${path}.`;
  }
  return `There is no tool called ${name}.`;
}

// ---------------------------------------------------------------- 5. What really happened
// Printed by the code, not by the AI: the AI's report can say "I added the tests" when it didn't (episode 6).
function whatReallyHappened(how: string) {
  const list = (items: string[]) => (items.length ? items.map((i) => `   - ${i}`).join("\n") : "   (none)");
  console.log(`\n================ What really happened (${how}) ================
Searched the API docs:\n${list(log.searched)}
Files saved:\n${list(log.saved)}
Test runs:\n${list(log.runs)}
Requests sent by hand:\n${list(log.requests)}
You allowed:\n${list(log.allowed)}
You refused:\n${list(log.refused)}`);
}

// ---------------------------------------------------------------- 6. The loop
// Ask the AI, do what it asks (if allowed), give it the results, repeat.
console.log(`Agent started for ${[...endpoints, task].filter(Boolean).join(" | ")} (${relative(process.cwd(), ROOT) || "this project"}).`);
const chat = toolChat(system, tools);
// If the AI service fails (busy, retired model, no credit), stop cleanly and still show what really happened.
async function ask(message: Parameters<typeof chat.send>[0]) {
  try { return await chat.send(message); }
  catch (e: any) {
    console.log(`\nThe AI service failed: ${e.message}\nTry again later, or set another AI_MODEL in .env.`);
    whatReallyHappened("stopped: the AI service failed");
    terminal.close();
    process.exit(1);
  }
}
let turn = await ask({ text: "Start." });
for (let step = 1; step <= MAX_STEPS; step++) {
  if (turn.text) console.log(`\nAI: ${turn.text}`);
  if ((turn.text ?? "").trim().length >= 80) planWritten = true;              // a few lines of text before the first file
  if (turn.calls.length === 0) { turn = await ask({ text: "Continue. Use a tool, or call finish." }); continue; }

  const results: ToolResult[] = [];
  for (const call of turn.calls) {
    if (call.name === "finish") {
      console.log(`\n[step ${step}] finish\n\nAI report:\n${call.args.report}`);
      whatReallyHappened("finished");
      terminal.close();
      process.exit(0);
    }
    const shown = call.name === "write_file" ? call.args.path : JSON.stringify(call.args);
    console.log(`\n[step ${step}] ${call.name} ${shown}`);
    const result = await runTool(call.name, call.args);
    console.log("   " + result.split("\n").filter((l) => l.trim()).slice(-3).join("\n   "));   // the last lines, so we can follow along
    results.push({ id: call.id, name: call.name, result });
  }
  turn = await ask({ results });                                        // the tools' answers go back to the AI
}
console.log(`\nStopped after ${MAX_STEPS} steps without finishing.`);
whatReallyHappened("stopped");
terminal.close();
process.exit(1);
