// npm run agent -- "GET /products/search"                                         tests for endpoints you name
// npm run agent -- "POST /carts/{id}" "corner cases: no product_id, quantity 0"      plus what you want covered
// npm run agent -- "End-to-end: search a product, add it to a cart, delete the cart"  a journey: it finds the endpoints
// npm run agent -- "Update our tests for the API changes"                            after the API changed (see npm run changes)
// npm run agent -- "POST /carts now needs the header X-Store-Id"                     a change your team told you about
//
// An AI agent that adds and updates BDD tests. You approve two things:
//   1. its plan, before it writes anything
//   2. the result, after the code has checked and run everything again ("n" puts every file back)
// In between it writes, runs and fixes its own work. Code checks every file it writes (agents/test-agent/checks.ts),
// and it can't finish until those checks pass and its tests pass (or fail only on a bug written in bugs.md).
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync, globSync } from "node:fs";
import { execSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { ROOT, settings } from "../../framework.config.ts";
import { exportSchema, schemaFileName, swaggerSchemas } from "../../src/utils/schema-export.ts";
import { projectCards, projectSpec, addNote } from "../rag/project-cards.ts";
import { search, loadIndex, forgetIndex } from "../rag/search.ts";
import { buildIndex } from "../rag/build.ts";
import { changeReport } from "../changes/compare.ts";
import { toolChat, hasAi, type Tool, type ToolResult } from "../ai/index.ts";
import { stepsAsText } from "./steps-catalog.ts";
import { checkFeature, checkStepFile, generalProblem } from "./checks.ts";
import { findOperation, REQUEST_STEP } from "../rag/match.ts";
import { operations } from "../rag/operations.ts";
import { addBug, today, syncBugTests, dropUntestedBugs, type Bug } from "./bugs.ts";

const MAX_STEPS = 60;                                   // a hard stop, so the agent can never run forever

// ---------------------------------------------------------------- 1. Can we start?
if (!hasAi()) { console.log("No AI set up. Add AI_PROVIDER and AI_API_KEY to your .env file (see .env.example)."); process.exit(1); }
// Each argument is an endpoint ("GET /pet/{petId}") or plain English (what to cover). You can mix them.
const ENDPOINT = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\//i;
const args = process.argv.slice(2).map((a) => a.trim()).filter(Boolean);
const endpoints = args.filter((a) => ENDPOINT.test(a)).map((a) => a.replace(/^\w+/, (m) => m.toUpperCase()));
const task = args.filter((a) => !ENDPOINT.test(a)).join("\n");

// The human's task in numbered parts, made by code: "searches for a product by name, creates a new cart, ...,
// reads the cart back and checks the product and quantity, ..." -> 1. searches for a product by name 2. ...
// "and" starts a new part only when a whole phrase follows it ("and quantity" stays with "checks the product").
const norm = (t: string) => t.toLowerCase().replace(/["'`]/g, "").replace(/\s+/g, " ").trim();
function taskClauses(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[,;:.\n]|\band\b|\bthen\b/i).map(norm).filter((c) => c.length > 2)) {
    if (out.length && raw.split(" ").length < 3 && !/^(no|an?|the)\b/.test(raw)) out[out.length - 1] += ` and ${raw}`;
    else out.push(raw);
  }
  return out;
}
const taskParts = taskClauses(task);
const stepText = (line: string) => line.trim().replace(/^(Given|When|Then|And|But)\s+/, "").replace(/\s+/g, " ");
// A part that asks to check something: a status only shows the request worked, not what came back.
const CHECK_PART = /\b(check|checks|checking|verif\w*|confirm\w*|assert\w*)\b/;
const STATUS_PART = /\b(gone|status|deleted|removed|not found|error|fails?|rejected|refused)\b/;
if (args.length === 0) {
  console.log(`Tell the agent what to test, e.g.
  npm run agent -- "GET /pet/findByTags"
  npm run agent -- "POST /pet" "corner cases: a pet without a name, an unknown id"
  npm run agent -- "End-to-end: add a pet, order it, delete it, check it's gone"
  npm run agent -- "Update our tests for the API changes"`);
  process.exit(1);
}
// The agent finds endpoints with the same search as the chatbot, so it needs the index from "npm run setup".
try { loadIndex(); } catch (e: any) { console.log(`${e.message}\nThe agent searches your API docs with it.`); process.exit(1); }

const spec = await projectSpec().catch((e) => { console.log(e.message); process.exit(1); });
let allCards = projectCards(spec);
const cards = allCards.filter((c) => endpoints.includes(c.endpoint));
if (cards.length !== endpoints.length) {
  const missing = endpoints.filter((e) => !allCards.some((c) => c.endpoint === e));
  console.log(`No card for: ${missing.join(", ")}. Check the spelling, e.g. "GET /pet/findByTags".`);
  process.exit(1);
}

// The agent needs a human to approve its plan and its result. In CI, or with no terminal, there is nobody to say yes.
if (!process.stdin.isTTY || settings.ci) {
  console.log("The test agent needs a human to approve its plan and its result. Run it in a terminal on your computer, not in CI.");
  process.exit(1);
}

// ---------------------------------------------------------------- 2. The tools
// The AI only sees the name, the description and what to send. The code in runTool decides what really happens.
const tools: Tool[] = [
  { name: "search_api_docs", description: "Search the API documentation (the Swagger file's endpoint cards) by meaning. Use it to find the endpoints for a task; never guess a path.",
    parameters: { type: "object", properties: { question: { type: "string", description: "e.g. add a product to a cart" } }, required: ["question"] } },
  { name: "read_card", description: "Read the full card of one endpoint, e.g. \"POST /carts/{id}\": parameters, request body, responses, the shape of the response and its stored schema file.",
    parameters: { type: "object", properties: { endpoint: { type: "string" } }, required: ["endpoint"] } },
  { name: "api_changes", description: "What changed in the API since the last setup: endpoints new, removed or changed (was / now), the tests that use them, and stored schema files that no longer match. Use it first when the task is about API changes.",
    parameters: { type: "object", properties: {} } },
  { name: "list_steps", description: "List every step sentence the framework already has, grouped by file.",
    parameters: { type: "object", properties: {} } },
  { name: "list_files", description: "List the project's files in one folder, e.g. features, steps, schemas.",
    parameters: { type: "object", properties: { folder: { type: "string" } }, required: ["folder"] } },
  { name: "read_file", description: "Read a file of the project.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "propose_plan", description: "Show the human your plan and wait for a yes. Nothing can be written before a plan is approved. Call it again to change the plan (a new yes is needed).",
    parameters: { type: "object", properties: {
      summary: { type: "string", description: "What you'll do, in two or three plain sentences. For an API change: what changed and why it matters for our tests." },
      scenarios: { type: "array", description: "One item per scenario you'll add or change.", items: { type: "object", properties: {
        name: { type: "string" }, checks: { type: "string", description: "What it sends and what it expects" },
        source: { type: "string", description: "Where each expectation comes from: the card line, or the human's task" },
        requests: { type: "array", items: { type: "string" }, description: "Every endpoint it sends, as on its card, e.g. GET /products/search" } },
        required: ["name", "checks", "source", "requests"] } },
      task_parts: { type: "array", description: "One item per numbered part of the human's task (see THE HUMAN'S TASK, IN PARTS): the steps of your feature that prove it.", items: { type: "object", properties: {
        part: { type: "integer", description: "The part's number" },
        scenario: { type: "string" },
        steps: { type: "array", items: { type: "string" }, description: "The exact step sentences that prove it, without Given/When/Then/And, e.g. the response field \"cart_items\" has an item with \"quantity\" = \"3\"" } },
        required: ["part", "scenario", "steps"] } },
      files: { type: "array", description: "Every file you'll create or change.", items: { type: "object", properties: {
        path: { type: "string" }, why: { type: "string" } }, required: ["path", "why"] } },
      questions: { type: "array", description: "Only real questions the docs can't answer. Leave empty if there are none.", items: { type: "string" } },
    }, required: ["summary", "scenarios", "files"] } },
  { name: "write_file", description: "Create or replace a file from your approved plan: a .feature in features/, or a step file steps/<area>.steps.ts. Send the whole file. The code checks it and tells you what to fix.",
    parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { name: "delete_file", description: "Delete a file you created in this run by mistake (not one that was there before).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "run_feature", description: "Run one feature file against the API and get the results. path is inside features/, e.g. carts/cart-flow.feature.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "send_request", description: "Send one request to the API under test, to check something by hand. path is relative, e.g. carts/123. Requests that change data need an approved plan.",
    parameters: { type: "object", properties: { method: { type: "string" }, path: { type: "string" }, body: { type: "string", description: "JSON, optional" },
      headers: { type: "string", description: "JSON object of extra headers, optional, e.g. {\"Authorization\": \"Bearer ...\"}" } }, required: ["method", "path"] } },
  { name: "report_bug", description: "Write a bug in bugs.md, in the framework's format, with the real date. Only after a run or a request showed the API doing something else than its card says. Returns the bug number for the tags @fail @bug-N.",
    parameters: { type: "object", properties: {
      title: { type: "string", description: "Short, e.g. PUT /carts/{cartId}/product/quantity: documented field success never comes back" },
      kind: { type: "string", enum: ["docs mismatch", "API bug"], description: "docs mismatch: the API works, but not as documented. API bug: it doesn't work." },
      endpoint: { type: "string" }, docs_say: { type: "string", description: "The card's line, quoted" },
      steps: { type: "string", description: "The requests in order, so anyone can repeat it: 1. POST /carts 2. POST /carts/{id} with {...} 3. PUT ..." }, expected: { type: "string", description: "What the card says should happen" },
      actual: { type: "string", description: "What the API really did: status and body, copied from the run" },
      feature: { type: "string", description: "features/... file of the scenario" }, scenario: { type: "string", description: "The scenario's name" },
    }, required: ["title", "kind", "endpoint", "docs_say", "steps", "expected", "actual", "feature", "scenario"] } },
  { name: "update_schema", description: "Update one stored schema file (schemas/) from the Swagger file, after an API change. Only if it is in your approved plan: schema files are the contract.",
    parameters: { type: "object", properties: { file: { type: "string", description: "e.g. product-response.schema.json" } }, required: ["file"] } },
  { name: "add_api_note", description: "Add a team note to an endpoint's card, for a change the human told you about that the Swagger file doesn't show yet. The chatbot and the search use it at once. Only if api-notes.json is in your approved plan.",
    parameters: { type: "object", properties: { endpoint: { type: "string" }, note: { type: "string" } }, required: ["endpoint", "note"] } },
  { name: "finish", description: "Stop, with a short report for the human. Only when the code's checks pass and every scenario passes or fails only on a bug in bugs.md.",
    parameters: { type: "object", properties: { report: { type: "string" } }, required: ["report"] } },
];

// ---------------------------------------------------------------- 3. The rules of the job
const system = `You are a careful test automation engineer in a Playwright + Cucumber (BDD) project. Your job: ${task ? "the human's task" : "add API tests for the endpoints"} below.

HOW YOU WORK (in this order)
1. Look first. Call list_steps. Read the card of every endpoint you need (read_card; find endpoints with search_api_docs, never guess a path).
   List features/ and read the features in the same area and bugs.md, and copy their style.
   If the task is about the API changing, call api_changes first.
2. Call propose_plan: one line per scenario, where each expectation comes from, and every request it sends. Then, for
   each numbered part of the human's task (below), the exact steps that prove it (task_parts). "checks the product
   and quantity" needs a step that checks the product and one that checks the quantity, not a status.
   If the task asks you to check something its card doesn't describe, send that GET by hand first (send_request) and
   use the real field names. Wait for the human's yes. What the human approved stays: never drop a request or a step
   of your plan to make a run pass.
3. Write the files of your plan (write_file). The code checks each file and tells you what's wrong: fix it and write it again.
4. Run every feature you wrote (run_feature) and fix your own mistakes until it passes. For every failure, ask:
   is the expectation on the card? Is my test data right? Does the API do the same by hand (send_request)?
5. If the API really does something else than its card says, that's a finding, not your mistake:
   call report_bug, tag the scenario that expects the documented behaviour "@fail @bug-N", and in a longer journey
   check only the status of that step, so the rest of the journey still runs.
6. Call finish with a short report.

THE PROJECT
- Base URL: ${settings.baseURL}. Paths in steps are added to it, so if the base URL already ends with part of a card's
  path (e.g. /api/v1/), leave that part out: card "GET /api/v1/Users/{id}" with base ".../api/v1/" is "/Users/{id}".
- Tests are .feature files in features/<area>/. Step sentences are code in steps/: steps/common/ works on any API;
  steps/<area>.steps.ts has steps for one area. You may never change src/, steps/common/ or the config.
- Use the steps that exist, word for word as list_steps shows them: every {string} is written in double quotes,
  e.g. When I send a GET request to "/products/search". Only if one is really missing, add it to steps/<area>.steps.ts (read it first if it exists,
  and send the whole file). Imports from steps/ start with ../src/.
- Read each card's "Response ... body" line: it says whether the body is a list or an object, and which stored schema
  file checks it. A page of results is an object with its list in a field (e.g. "data"): use the steps with
  'the response field "data"', not the ones with 'the response list'.

THE RULES
- Only expect status codes and fields that are on the card, or that the human's task asks for. Never a guess.
- Check what each step sends back: when a card documents a response body, check at least one of its fields (or the
  body against its schema file), also inside a journey. That's how you find where the API and its docs disagree.
- SCHEMA FIRST: check the main response against its stored schema file (the card names it), in a scenario tagged @schema.
  Schema files are the contract: you never write them. If one has no required fields, also check a field from the card.
- Corner cases (unknown id, missing or wrong field, zero or negative number): expect the code the card lists for that
  case (e.g. 404, 422). If the card lists none, send it by hand, don't assert a guess, and put it in your report.
  A corner case changes ONE thing: everything else in the request is valid (a real cart, a valid body), so the error
  can only come from what the scenario tests. Name it after that thing ("... with an unknown cart id").
- Never write a real id from the server into a test (ids change when the data is reset): find it with a request in the
  scenario and save it. A made-up id ("00000000000000000000000000") is fine only in a scenario about an unknown id.
- Read what each response code is for. "404 resource not found" is for something that doesn't exist (an unknown id in
  the path), not for a search or a filter with no results: that is a 200 with an empty list. "405 method not allowed"
  is about the HTTP method. Don't turn a general error line into a test case unless your task asks for it.
- End-to-end flows: one scenario that follows the whole journey. Save each id from its response ("I save the response
  field "id" as "cartId"") and use it later as {cartId}. Check every status, read the result back at the end.
- The server is shared: make new data with {random} or {randomId}. Clean up everything you create: put
  "afterwards, clean up with a DELETE request to "..."" right after the step that saves the id.
  If you create something by hand (send_request), delete it by hand when you're done.
- Never change an expectation just to make a test pass. Never write a date or a value you didn't see.
- Logins: never write a password or token in a test. Use {env:NAME} (e.g. {env:ADMIN_PASSWORD}) and say in your plan
  which values the human must add to .env. If the docs don't name an account, ask in your plan's questions.
- A bug is where the API breaks a promise of the docs: a documented field missing, a wrong type, a wrong status, a value
  outside the listed ones. The text of a response line ("Response 200: Item added") or a field's example describes the
  answer; it isn't a promised value, so a different text is no bug.
- API changes: in your plan, say for each change in plain words what changed, which of our tests it touches, and what
  you'll do: update a scenario, add one (a new required field: a scenario without it, expecting the card's error code;
  a new auth header: a scenario without it, expecting 401 if the card lists it), or update a stored schema file
  (update_schema, and put it in the plan: the human approves contract changes). If the human tells you about a change
  the Swagger file doesn't show, add it to the card with add_api_note (api-notes.json in your plan).

${task ? `The human's task:\n${task}\n\nTHE HUMAN'S TASK, IN PARTS (prove each one in task_parts):\n${taskParts.map((p, i) => `${i + 1}. ${p}`).join("\n")}\n\n` : ""}Endpoint cards the human named:
${cards.map((c) => c.text).join("\n\n") || "(none: find them with search_api_docs)"}`;

// ---------------------------------------------------------------- 4. What each tool really does, and who decides
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const log = { searched: [] as string[], runs: [] as string[], requests: [] as string[], bugs: [] as string[], notes: [] as string[] };

async function askHuman(question: string): Promise<string | null> {
  const answer = (await terminal.question(`\n  ✋ ${question} (y / n and what to change) > `)).trim();
  if (answer.toLowerCase() === "y") return null;                                      // null means: yes
  return answer.replace(/^n\s*/i, "") || "The human said no.";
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
const canWrite = (path: string) => /^features\/[\w\-/]+\.feature$/.test(path) || /^steps\/[\w\-]+\.steps\.ts$/.test(path);

// Every file the agent changes, as it was before, so "n" at the end puts everything back.
const originals = new Map<string, string | null>();
function remember(path: string) {
  if (originals.has(path)) return;
  const file = join(ROOT, path);
  originals.set(path, existsSync(file) ? readFileSync(file, "utf8") : null);
}

const readFiles = new Set<string>();                    // the files the agent has seen in this run
let plan: { files: Set<string>; promises: { scenario: string; requests: string[] }[]; parts: { part: string; scenario: string; step: string }[] } | undefined;
           // set once the human approves a plan
let clock = 0;                                          // counts writes and runs, to know if a run is older than a write
const lastWrite = new Map<string, number>();            // file -> when it was last written
const lastRun = new Map<string, { at: number; ok: boolean; counts: string }>();   // feature -> its last run
let stepFilesWrittenAt = 0;
const notInDocs = new Set<string>();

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

function runFeatures(features: string[]): { output: string; counts: string; ok: boolean } {
  let output: string;
  const list = features.map((f) => `"${f.replace(/^features\//, "")}"`).join(" ");
  try {
    output = execSync(`npx bddgen && npx playwright test ${list} --reporter=list`, { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
  } catch (e: any) {
    output = `${e.stdout ?? ""}${e.stderr ?? ""}`;                           // failing tests: the output is still what we want
  }
  const counts = output.match(/^\s*\d+ (passed|failed|flaky|skipped|did not run|interrupted).*$/gm)?.map((l) => l.trim()).join(", ") ?? "";
  const ok = /\d+ passed/.test(counts) && !/failed|did not run|interrupted|flaky/.test(counts);
  return { output, counts: counts || "did not run (see the output)", ok };
}

function checksFor(path: string, content: string) {
  return path.endsWith(".feature") ? checkFeature(spec, path, content, task) : checkStepFile(path, content);
}

function showPlan(args: Record<string, any>): string {
  const scenarios = (args.scenarios ?? []).map((s: any, i: number) => `  ${i + 1}. ${s.name}\n       checks: ${s.checks}\n       sends:  ${(s.requests ?? []).join(", ") || "-"}\n       from:   ${s.source}`).join("\n");
  const files = (args.files ?? []).map((f: any) => {
    const exists = existsSync(join(ROOT, f.path));
    const kind = String(f.path).startsWith("schemas/") ? "CONTRACT CHANGE" : exists ? "change" : "new";
    return `  - ${f.path} (${kind}): ${f.why}`;
  }).join("\n");
  const questions = (args.questions ?? []).filter((q: string) => q.trim()).map((q: string) => `  - ${q}`).join("\n");
  const parts = taskParts.map((t, i) => {
    const p = (args.task_parts ?? []).find((x: any) => Number(x.part) === i + 1);
    return `  ${i + 1}. ${t}\n       → ${p ? `${p.scenario}: ${(p.steps ?? []).join(" / ")}` : "(not covered)"}`;
  }).join("\n");
  return `${args.summary ?? "(no summary)"}\n\nScenarios:\n${scenarios || "  (none)"}${parts ? `\n\nYour task, point by point:\n${parts}` : ""}\n\nFiles:\n${files || "  (none)"}${questions ? `\n\nQuestions for you:\n${questions}` : ""}`;
}

async function runTool(name: string, args: Record<string, any>): Promise<string> {
  const path = String(args.path ?? args.folder ?? "").replace(/^\.\//, "");
  if (["list_files", "read_file", "run_feature", "write_file", "delete_file"].includes(name) && !safe(path)) {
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

  if (name === "api_changes") return changeReport(spec);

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

  if (name === "propose_plan") {
    const endpoints = new Set(operations(spec).map((o) => o.endpoint));
    const unknown = (args.scenarios ?? []).flatMap((x: any) => (x.requests ?? []).map((r: string) => r.trim())).filter((r: string) => !endpoints.has(r));
    const partProblems: string[] = [];
    taskParts.forEach((t, i) => {
      const p = (args.task_parts ?? []).find((x: any) => Number(x.part) === i + 1);
      const steps: string[] = (p?.steps ?? []).map((x: string) => stepText(String(x))).filter(Boolean);
      if (!steps.length) { partProblems.push(`part ${i + 1} ("${t}") has no step that proves it`); return; }
      if (CHECK_PART.test(t) && !STATUS_PART.test(t)) {
        const checks = steps.filter((x) => !/^the response status is/.test(x) && /^(the response|every item)/.test(x));
        const wanted = t.replace(/^.*?\b(check|checks|checking|verif\w*|confirm\w*|assert\w*)\b/, "").split(/\band\b|,/).filter((x) => x.trim()).length;
        if (checks.length < Math.max(1, wanted)) partProblems.push(`part ${i + 1} ("${t}") asks to check ${wanted > 1 ? `${wanted} things` : "something"}: give a step on the response's fields for each (a status only shows the request worked)`);
      }
    });
    if (partProblems.length) return `Not shown to the human yet: in task_parts, ${partProblems.join("; ")}. To check something its card doesn't describe, send that GET by hand first (send_request) and use the real field names.`;
    if (unknown.length) return `Not shown to the human yet: ${[...new Set(unknown)].join(", ")} ${unknown.length > 1 ? "aren't endpoints" : "isn't an endpoint"} on the cards. Write each request as its card names it (e.g. GET /carts/{id}); find them with search_api_docs.`;
    console.log(`\n================ The agent's plan ================\n${showPlan(args)}\n==================================================`);
    const no = await askHuman("Go ahead with this plan?");
    if (no) { plan = undefined; return `Not approved. The human said: ${no}\nChange the plan and propose it again.`; }
    plan = {
      files: new Set((args.files ?? []).map((f: any) => String(f.path).replace(/^\.\//, ""))),
      promises: (args.scenarios ?? []).map((x: any) => ({ scenario: String(x.name), requests: (x.requests ?? []).map((r: string) => r.trim()) })),
      parts: (args.task_parts ?? []).flatMap((p: any) => (p.steps ?? []).map((x: string) => ({ part: taskParts[Number(p.part) - 1] ?? String(p.part), scenario: String(p.scenario), step: stepText(String(x)) }))),
    };
    return "Approved. Write the files of your plan; the code checks each one. Then run them.";
  }

  if (name === "run_feature") {
    const feature = path.replace(/^features\//, "");
    if (!feature.endsWith(".feature") || !existsSync(join(ROOT, "features", feature))) return `No feature called features/${feature}.`;
    const run = runFeatures([feature]);
    lastRun.set(`features/${feature}`, { at: ++clock, ok: run.ok, counts: run.counts });
    log.runs.push(`features/${feature}: ${run.counts}`);
    return run.output.slice(-6000);
  }

  if (name === "send_request") {
    if (String(args.path).includes("://")) return "Not allowed: only the API under test.";
    const method = String(args.method).toUpperCase();
    if (method !== "GET" && !plan) return "Not allowed yet: requests that change data need an approved plan. Propose your plan first.";
    let extra: Record<string, string> = {};
    try { extra = args.headers ? JSON.parse(String(args.headers)) : {}; } catch { return "headers must be a JSON object."; }
    if (args.body && (method === "GET" || method === "HEAD")) return "A GET request has no body. Put query parameters in the path, e.g. products/search?q=Pliers.";
    const res = await fetch(settings.baseURL + String(args.path).replace(/^\/+/, ""), {
      method, body: args.body,
      headers: { ...settings.headers, ...(args.body ? { "Content-Type": "application/json" } : {}), ...extra },
    });
    log.requests.push(`${method} ${args.path} → ${res.status}`);
    const text = await res.text();
    if (method === "POST" && res.ok) handMade(String(args.path), text);
    return `HTTP ${res.status}\n${text.slice(0, 2000)}`;
  }

  if (name === "write_file") {
    if (path.startsWith("schemas/")) return "Not allowed: schema files are the contract. Use update_schema, and only if it's in your approved plan.";
    if (path === "bugs.md") return "Not allowed: use report_bug, so the bug gets the framework's format and the real date.";
    if (!canWrite(path)) return "Not allowed: you may write features/**/*.feature and steps/<area>.steps.ts.";
    if (!plan) return "Not allowed yet: propose your plan first (propose_plan) and wait for the human's yes.";
    if (!plan.files.has(path)) return `Not allowed: ${path} isn't in the approved plan. Propose the plan again with this file in it.`;
    const file = join(ROOT, path);
    if (existsSync(file) && !readFiles.has(path)) return `Not allowed: ${path} already exists and you haven't read it. Read it first, then send the whole file.`;
    console.log(preview(file, String(args.content)));                        // what changes, for everyone watching
    remember(path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, String(args.content));
    readFiles.add(path);
    lastWrite.set(path, ++clock);
    if (path.startsWith("steps/")) stepFilesWrittenAt = clock;
    const check = checksFor(path, String(args.content));
    check.notInDocs.forEach((f) => notInDocs.add(f));
    if (check.problems.length) return `Saved ${path}, but the code's checks found problems. Fix them and write the file again:\n- ${check.problems.join("\n- ")}`;
    return `Saved ${path}. The code's checks pass.${path.endsWith(".feature") ? " Now run it." : ""}`;
  }

  if (name === "delete_file") {
    if (originals.get(path) !== null) return "Not allowed: you may only delete a file you created in this run.";
    rmSync(join(ROOT, path), { force: true });
    originals.delete(path); lastWrite.delete(path); lastRun.delete(path);
    if (path.startsWith("steps/")) stepFilesWrittenAt = ++clock;
    return `Deleted ${path}.`;
  }

  if (name === "report_bug") {
    if (!plan) return "Not allowed yet: propose your plan first.";
    if (!log.runs.length && !log.requests.length) return "Not allowed: a bug needs proof. Run the feature or send the request first, and copy what the API really did.";
    // A bug needs a promise the card really makes for this case, not a general error line.
    const op = operations(spec).find((o) => o.endpoint === String(args.endpoint ?? "").trim());
    const code = Number(String(args.expected ?? "").match(/\b[1-5]\d\d\b/)?.[0]);
    const general = op && code ? generalProblem(op, code, task) : undefined;
    if (general) return `Not a bug: ${general} Remove that scenario instead.`;
    remember("bugs.md");
    const n = addBug(args as Bug);
    log.bugs.push(`Bug ${n}: ${args.title} (${args.kind})`); bugNumbersThisRun.push(n);
    console.log(`     bugs.md: added Bug ${n}: ${args.title}`);
    return `Added Bug ${n} to bugs.md with today's date. Tag the scenario "${args.scenario}" with @fail @bug-${n}.`;
  }

  if (name === "update_schema") {
    const fileName = String(args.file ?? "").replace(/^schemas\//, "");
    const schemaPath = `schemas/${fileName}`;
    if (!plan?.files.has(schemaPath)) return `Not allowed: ${schemaPath} isn't in the approved plan. Schema files are the contract: the human must approve the change in a plan.`;
    const schemaName = Object.keys(swaggerSchemas(spec)).find((n) => schemaFileName(n) === fileName);
    if (!schemaName) return `The Swagger file has no schema for ${fileName}.`;
    const content = JSON.stringify(exportSchema(spec, schemaName), null, 2) + "\n";
    console.log(preview(join(ROOT, schemaPath), content));
    remember(schemaPath);
    writeFileSync(join(ROOT, schemaPath), content);
    return `Updated ${schemaPath} from the Swagger file.`;
  }

  if (name === "add_api_note") {
    if (!plan?.files.has("api-notes.json")) return "Not allowed: api-notes.json isn't in the approved plan.";
    const endpoint = String(args.endpoint ?? "").trim();
    if (!allCards.some((c) => c.endpoint === endpoint)) return `No card for "${endpoint}".`;
    remember("api-notes.json");
    addNote(endpoint, String(args.note), today());
    await buildIndex(() => {});                                               // the chatbot and the search see it at once
    forgetIndex();
    allCards = projectCards(spec);
    log.notes.push(`${endpoint}: ${args.note}`);
    console.log(`     api-notes.json: ${endpoint}: ${args.note}`);
    return `Added the note to the card of ${endpoint} and rebuilt the search index.`;
  }
  return `There is no tool called ${name}.`;
}

// Something the agent created by hand (POST answered with an id) is deleted by the code at the end, if the API
// has a DELETE for it: the server is shared, and an AI forgets.
const madeByHand: string[] = [];
function handMade(path: string, body: string) {
  let id: unknown;
  try { id = JSON.parse(body)?.id; } catch { return; }
  if (id === undefined || id === null) return;
  const base = path.split("?")[0].replace(/^\/+|\/+$/g, "");
  const ops = operations(spec);
  const del = ops.find((o) => o.method === "DELETE" && new RegExp(`^/?${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/\\{[^}]+\\}$`).test(o.path.replace(/^\//, "")));
  if (del) madeByHand.push(`${base}/${id}`);
}
async function deleteHandMade() {
  for (const path of madeByHand.splice(0)) {
    const res = await fetch(settings.baseURL + path, { method: "DELETE", headers: settings.headers }).catch(() => undefined);
    log.requests.push(`DELETE ${path} → ${res?.status ?? "failed"} (clean-up by the code)`);
  }
}

// Can the agent stop? Only when everything it wrote passes the code's checks, and each feature it wrote
// was run after its last change and passed (a scenario tagged @fail @bug-N passes when it fails).
// What the human approved must still be in the tests at the end: a failing run is fixed, not deleted.
function planDropped(): string[] {
  if (!plan) return [];
  const features = [...lastWrite.keys()].filter((p) => p.endsWith(".feature") && existsSync(join(ROOT, p))).map((p) => readFileSync(join(ROOT, p), "utf8"));
  const lines = features.flatMap((f) => f.split("\n"));
  const ops = operations(spec);
  const sent = new Set(lines.map((l) => l.match(REQUEST_STEP)).filter(Boolean).map((m) => findOperation(ops, m![1], m![2])?.endpoint).filter(Boolean));
  const steps = new Set(lines.map(stepText));
  const why: string[] = [];
  for (const p of plan.parts) {
    // A step with a block below it ("the request body is:" + a """ block or a table) matches the plan's one-line version.
    const blockSteps = [...steps].filter((x) => x.endsWith(":"));
    const found = steps.has(p.step) || blockSteps.some((x) => p.step.startsWith(x));
    if (!found) why.push(`Your approved plan proves "${p.part}" with the step: ${p.step}. No feature has that step any more. Don't drop a part of the task to get a pass: find out why it fails (send_request shows what the API really does), or propose a changed plan.`);
  }
  for (const p of plan.promises) {
    for (const r of p.requests) if (!sent.has(r)) why.push(`Your approved plan sends ${r} in "${p.scenario}", but your features don't any more. Don't drop a part of the plan to get a pass: find out why it fails (send_request shows what the API really does), or propose a changed plan.`);
  }
  return why;
}

function notDoneYet(): string[] {
  const why: string[] = [...planDropped()];
  for (const path of lastWrite.keys()) {
    const problems = checksFor(path, readFileSync(join(ROOT, path), "utf8")).problems;
    if (problems.length) why.push(...problems);
    if (!path.endsWith(".feature")) continue;
    const run = lastRun.get(path);
    if (!run || run.at < lastWrite.get(path)! || run.at < stepFilesWrittenAt) why.push(`${path} changed since its last run: run it.`);
    else if (!run.ok) why.push(`${path} doesn't pass yet (${run.counts}). Fix your test, or if the API is wrong, report_bug and tag the scenario @fail @bug-N.`);
  }
  return why;
}

// ---------------------------------------------------------------- 5. What really happened
// Printed by the code, not by the AI: the AI's report can say "I added the tests" when it didn't.
const bugNumbersThisRun: number[] = [];
async function wrapUp(how: string, report?: string) {
  await deleteHandMade();
  if (originals.has("bugs.md")) {
    const written = [...lastWrite.keys()].filter((p) => p.endsWith(".feature") && existsSync(join(ROOT, p)));
    syncBugTests(written.map((p) => ({ path: p, text: readFileSync(join(ROOT, p), "utf8") })));
    const all = globSync("features/**/*.feature", { cwd: ROOT }).map((p) => readFileSync(join(ROOT, p), "utf8"));
    for (const n of dropUntestedBugs(bugNumbersThisRun, all)) {
      log.bugs = log.bugs.map((b) => (b.startsWith(`Bug ${n}:`) ? `${b}, taken out again: no scenario carries @bug-${n}` : b));
    }
  }
  const list = (items: string[]) => (items.length ? items.map((i) => `   - ${i}`).join("\n") : "   (none)");
  const changed = [...originals.keys()];
  const features = changed.filter((p) => p.endsWith(".feature") && existsSync(join(ROOT, p)));
  let finalRun = "   (no features changed)";
  if (features.length) {
    console.log("\nThe code runs every changed feature once more...");
    const run = runFeatures(features);
    finalRun = `   ${features.join(", ")}: ${run.counts}`;
  }
  if (report) console.log(`\nAI report:\n${report}`);
  console.log(`\n================ What really happened (${how}) ================
Plan:\n${plan ? "   approved by you" : "   none approved"}
Files changed:\n${list(changed.map((p) => `${p}${originals.get(p) === null ? " (new)" : ""}`))}
Final run, by the code:\n${finalRun}
Bugs written in bugs.md:\n${list(log.bugs)}
Team notes added to the cards:\n${list(log.notes)}
Fields the tests check that the docs don't describe (seen in real responses: the docs are behind):\n${list([...notInDocs])}
Searched the API docs:\n${list(log.searched)}
Test runs by the agent: ${log.runs.length}   Requests by hand: ${log.requests.length}${log.requests.some((r) => r.includes("clean-up by the code")) ? `\nDeleted by the code (made by hand): ${log.requests.filter((r) => r.includes("clean-up by the code")).length}` : ""}`);
  if (!changed.length) return;
  const no = await askHuman("Keep these changes?");
  if (!no) { console.log("Kept. Review them with git diff, and commit when you're happy."); return; }
  for (const [path, before] of originals) {
    if (before === null) rmSync(join(ROOT, path), { force: true }); else writeFileSync(join(ROOT, path), before);
  }
  if (originals.has("api-notes.json")) await buildIndex(() => {});
  console.log("Not kept: every file is back as it was.");
}

// ---------------------------------------------------------------- 6. The loop
// Ask the AI, do what it asks (if allowed), give it the results, repeat.
console.log(`Agent started for ${[...endpoints, task].filter(Boolean).join(" | ")} (${relative(process.cwd(), ROOT) || "this project"}).`);
const chat = toolChat(system, tools);
async function stop(how: string, code: number, report?: string): Promise<never> {
  await wrapUp(how, report);
  terminal.close();
  process.exit(code);
}
// If the AI service fails (busy, retired model, no credit), stop cleanly and still show what really happened.
async function ask(message: Parameters<typeof chat.send>[0]) {
  try { return await chat.send(message); }
  catch (e: any) {
    console.log(`\nThe AI service failed: ${e.message}\nTry again later, or set another AI_MODEL in .env.`);
    return stop("stopped: the AI service failed", 1);
  }
}
let refusedFinish = 0;
let turn = await ask({ text: "Start." });
for (let step = 1; step <= MAX_STEPS; step++) {
  if (turn.text) console.log(`\nAI: ${turn.text}`);
  if (turn.calls.length === 0) { turn = await ask({ text: "Continue. Use a tool, or call finish." }); continue; }

  const results: ToolResult[] = [];
  for (const call of turn.calls) {
    if (call.name === "finish") {
      const why = notDoneYet();
      if (why.length && refusedFinish < 3) {
        refusedFinish++;
        console.log(`\n[step ${step}] finish → not yet: ${why.length} thing(s) to fix`);
        results.push({ id: call.id, name: call.name, result: `Not finished yet:\n- ${why.join("\n- ")}` });
        continue;
      }
      console.log(`\n[step ${step}] finish`);
      await stop(why.length ? "finished, with problems left" : "finished", why.length ? 1 : 0, String(call.args.report ?? ""));
    }
    const shown = call.name === "write_file" ? call.args.path : call.name === "propose_plan" ? "" : JSON.stringify(call.args);
    console.log(`\n[step ${step}] ${call.name} ${shown}`);
    let result: string;
    try { result = await runTool(call.name, call.args); }
    catch (e: any) { result = `That failed: ${e.message}`; }                // an error goes back to the AI, it doesn't stop the run
    if (call.name !== "propose_plan") console.log("   " + result.split("\n").filter((l) => l.trim()).slice(-3).join("\n   "));
    results.push({ id: call.id, name: call.name, result });
  }
  turn = await ask({ results });                                        // the tools' answers go back to the AI
}
console.log(`\nStopped after ${MAX_STEPS} steps without finishing.`);
await stop("stopped", 1);
