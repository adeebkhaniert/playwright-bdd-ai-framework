// The checks every file the test agent writes must pass, in plain code (no AI), before it may finish.
// Each rule is a mistake a reviewer would otherwise have to catch by hand:
//   - a step sentence the framework doesn't have
//   - a status code the endpoint's card doesn't list
//   - a list step on a response that is an object (a page with its list in "data", say)
//   - a stored schema file that doesn't exist, isn't the endpoint's, or has no required fields and is the only check
//   - a clean-up registered late (if a step fails first, the data stays on the server) or twice
//   - something created and never deleted
//   - @fail without @bug-N, or a @bug-N that isn't in bugs.md
//   - a step file importing a file that doesn't exist
// It also lists the fields a test checks that the docs don't describe: fine if a real response has them,
// and they go in the report, so you know where the docs are behind.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ROOT } from "../../framework.config.ts";
import type { Spec } from "../../src/utils/swagger.ts";
import { refName, schemaFileName } from "../../src/utils/schema-export.ts";
import { operations, makeResolver, type Operation } from "../rag/operations.ts";
import { findOperation, pathParams, REQUEST_STEP } from "../rag/match.ts";
import { listSteps } from "./steps-catalog.ts";
import { bugNumbers, bugEndpoints } from "./bugs.ts";

export type CheckResult = { problems: string[]; notInDocs: string[] };

// "the response status is {int}" -> a regular expression that matches the sentences of that step
function stepPattern(text: string): RegExp {
  const parts = text.split(/(\{string\}|\{int\}|\{float\}|\{word\}|\{\}|\([^)]*\))/);
  const source = parts.map((p) => {
    if (p === "{string}") return `"(?:[^"\\\\]|\\\\.)*"`;
    if (p === "{int}") return "-?\\d+";
    if (p === "{float}") return "-?\\d*\\.?\\d+";
    if (p === "{word}") return "[^\\s]+";
    if (p === "{}") return ".*";
    if (/^\(.*\)$/.test(p)) return `(?:${p.slice(1, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})?`;   // optional text: item(s)
    return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return new RegExp(`^${source}$`);
}

const STEP_LINE = /^\s*(Given|When|Then|And|But|\*)\s+(.+?)\s*$/;

// The step a sentence was probably meant to be, written as an example: I send a GET request to "/products/search"
function closestStep(sentence: string, texts: string[]): string {
  const words = (t: string) => new Set(t.toLowerCase().replace(/\{\w*\}|"[^"]*"/g, " ").split(/[^a-z]+/).filter((w) => w.length > 1));
  const mine = words(sentence);
  let best = "", score = 0;
  for (const text of texts) {
    const theirs = words(text);
    const same = [...theirs].filter((w) => mine.has(w)).length / Math.max(theirs.size, mine.size, 1);
    if (same > score) { score = same; best = text; }
  }
  if (!best) return "";
  // If only the quotes are missing, write the fixed sentence: I send a GET request to "/products/search"
  const parts = best.split(/(\{string\}|\{int\}|\{float\}|\{word\}|\{\}|\([^)]*\))/).filter((p) => p !== "");
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const loose = new RegExp("^" + parts.map((p) => (p === "{string}" ? `"?(.+?)"?` : p === "{int}" || p === "{float}" ? "(-?[\\d.]+)" : p === "{word}" ? "(\\S+)" : p === "{}" ? "(.*)"
    : /^\(.*\)$/.test(p) ? `(${esc(p)}|${esc(p.slice(1, -1))})?` : esc(p))).join("") + "$");
  const m = sentence.match(loose);
  if (m) {
    let g = 1;
    const fixed = parts.map((p) => {
      if (p === "{string}") return `"${m[g++]}"`;
      if (/^\{\w*\}$/.test(p)) return m[g++];
      if (/^\(.*\)$/.test(p)) { const got = m[g++]; return got === p ? p.slice(1, -1) : got ?? ""; }   // "item(s)" -> "items"
      return p;
    }).join("");
    if (fixed !== sentence) return ` Write it as: ${fixed.replace(/schema file "schemas\//, 'schema file "')}`;
  }
  return ` The closest step is: ${best}${best.includes("{string}") ? ` (every {string} in double quotes)` : ""}.`;
}
const field = (name: string) => new RegExp(`"${name}"`);

// The documented body of a response, walked down a path like "data.0.id" or "cart_items[0].quantity".
// Returns true / false, or undefined when the docs describe no body at all (then we can't tell).
function documented(spec: Spec, schema: any, path: string): boolean | undefined {
  if (!schema) return undefined;
  const { resolve, flatten } = makeResolver(spec.raw);
  let node = flatten(schema);
  for (const part of path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean)) {
    if (!node) return false;
    if (/^\d+$/.test(part)) { if (resolve(node).type !== "array") return false; node = flatten(resolve(node).items); continue; }
    const props = node.properties ?? {};
    if (!(part in props)) return node.additionalProperties ? true : false;
    node = flatten(props[part]);
  }
  return true;
}

// The schema of one field of a response, e.g. "result" -> { type: "string" } (undefined if the docs don't say)
function fieldSchema(spec: Spec, schema: any, path: string): any {
  const { resolve, flatten } = makeResolver(spec.raw);
  let node = flatten(schema);
  for (const part of path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean)) {
    if (!node) return undefined;
    node = /^\d+$/.test(part) ? flatten(resolve(node).items) : flatten((node.properties ?? {})[part]);
  }
  return node;
}

// Looks like a real id from the server: a ULID, a UUID, or a long number.
const ID_LIKE = /^([0-9A-HJKMNP-TV-Z]{26}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{4,})$/i;
const UNKNOWN_CASE = /unknown|non-?existent|not exist|invalid|missing|wrong|deleted|not found|fake|bad|random/i;

function successSchema(op: Operation, status?: number) {
  const r = status ? op.responses.find((x) => x.code === String(status)) : op.responses.find((x) => x.code.startsWith("2") && x.schema);
  return r?.schema;
}

// A general error line (on most endpoints) is a test case only where it can really happen:
//   404 needs an id in the path that can be unknown or deleted; 405 and the rest only if the human's task asks for it.
function generalProblem(op: Operation, code: number, task: string): string | undefined {
  const r = op.responses.find((x) => x.code === String(code));
  if (!r?.general || task.includes(String(code))) return undefined;
  if (code === 404 && /\{[^}]+\}/.test(op.path)) return undefined;
  if (code === 422 || code === 400 || code === 401 || code === 403) return undefined;   // invalid input, no login: real cases
  const hint = code === 404 ? " This path has no id that could be unknown: a search or a list with no results answers 200 with an empty list. Check that instead." : "";
  return `${code} on ${op.endpoint} is a general line of this API (${r.general}: "${r.description}"), not a promise for this case. Don't test it unless your task asks.${hint}`;
}

export function checkFeature(spec: Spec, file: string, text: string, task = ""): CheckResult {
  const ops = operations(spec);
  const { resolve } = makeResolver(spec.raw);
  const catalog = listSteps();
  const stepTexts = catalog.map((s) => s.text);
  const steps = stepTexts.map(stepPattern);
  const bugs = bugNumbers();
  const problems: string[] = [];
  const notInDocs = new Set<string>();
  const lines = text.split("\n");

  // Endpoints a known-bug scenario (@fail) checks: a journey may check only the status of those.
  const bugCovered = new Set<string>();
  {
    let tags: string[] = [], inFail = false, featureFail = false;
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith("@")) { tags.push(...t.split(/\s+/)); continue; }
      if (/^Feature:/.test(t)) { featureFail = tags.includes("@fail"); tags = []; continue; }
      if (/^(Scenario|Scenario Outline|Background|Rule):/.test(t)) { inFail = featureFail || tags.includes("@fail"); tags = []; continue; }
      const r = line.match(REQUEST_STEP);
      if (r && inFail) { const o = findOperation(ops, r[1], r[2]); if (o) bugCovered.add(o.endpoint); }
    }
  }
  // The card documents a body for this response: is it checked at all?
  const documentsBody = (o: Operation, code?: number) => {
    const body = resolve(successSchema(o, code) ?? {});
    return !!(body && (Object.keys(body.properties ?? {}).length || body.type === "array" || body.allOf));
  };
  let pendingBody: { op: Operation; line: number } | undefined;
  const bugEndpoint = bugEndpoints();
  let requestsInScenario: { endpoint: string; line: number }[] = [];
  const bodyUnchecked = () => {
    if (!pendingBody || bugCovered.has(pendingBody.op.endpoint) || !documentsBody(pendingBody.op, status)) return;
    const fields = Object.keys(resolve(successSchema(pendingBody.op, status) ?? {})?.properties ?? {}).slice(0, 4).join(", ");
    problems.push(`${where(pendingBody.line)}: the card of ${pendingBody.op.endpoint} documents what it sends back${fields ? ` (${fields})` : ""}, and nothing checks it. Check at least one documented field, or the body against its schema file.`);
  };

  let featureTags: string[] = [], pendingTags: string[] = [], scenario = "", scenarioTags: string[] = [];
  let op: Operation | undefined, status: number | undefined;
  let saved: { name: string; afterPost?: Operation; line: number }[] = [];
  let cleanups: string[] = [], previousStep = "", weakSchema: { file: string; line: number; field?: string } | undefined;
  let checkedInBlock: string[] = [];
  let blockFields = { op: undefined as Operation | undefined, status: undefined as number | undefined, line: 0, documented: 0, other: [] as string[] };
  let madeUp: { line: number; value: string }[] = [];   // ids written by hand in this scenario
  let bodySet = false;                                 // a "the request body ..." step since the last request
  let lastRequest: { op: Operation; line: number; hadBody: boolean } | undefined;                  // fields checked on the current response, in any order
  // At the end of a response's checks: a schema with no required fields needs a real field check next to it.
  function closeBlock() {
    if (weakSchema) {
      const f = weakSchema.field;
      const ok = f ? checkedInBlock.some((p) => p === `${f}[]` || p.startsWith(`${f}.`) || p.startsWith(`${f}[`)) : checkedInBlock.length > 0;
      if (!ok) problems.push(`${where(weakSchema.line)}: schemas/${weakSchema.file} has no required fields, so it passes on almost any body (even {}). ${f ? `Also check the items themselves, e.g. the response field "${f}" has an item with "name" = "...", with a value from the card or from your task.` : "Also check a field from the card."}`);
    }
    // The docs describe this answer, and the test checks only fields they don't: it follows the API, not the docs.
    const b = blockFields;
    if (b.op && b.other.length && !b.documented && ![...featureTags, ...scenarioTags].includes("@fail")) {
      const body = resolve(successSchema(b.op, b.status) ?? {});
      const promised = Object.keys(body?.properties ?? {});
      if (promised.length) problems.push(`${where(b.line)}: the docs of ${b.op.endpoint} describe ${promised.map((x) => `"${x}"`).join(", ")}, but this test checks only ${b.other.map((x) => `"${x}"`).join(", ")}, which they don't. Check what the docs promise. If the API answers differently, that's a finding: report_bug and give it a @fail @bug-N scenario; in the journey, check only the status of this step.`);
    }
    blockFields = { op: undefined, status: undefined, line: 0, documented: 0, other: [] };
    weakSchema = undefined; checkedInBlock = [];
  }

  const where = (i: number) => `${file}, line ${i + 1}`;
  function endScenario() {
    bodyUnchecked(); pendingBody = undefined;
    closeBlock();
    for (const s of saved) {
      if (!s.afterPost) continue;
      const deletable = ops.some((o) => o.method === "DELETE" && o.path.startsWith(s.afterPost!.path.replace(/\/$/, "")) && /\{[^}]+\}$/.test(o.path));
      const used = cleanups.some((c) => c.includes(`{${s.name}}`));
      if (deletable && !used) problems.push(`${where(s.line)}: this scenario creates something ({${s.name}}) and never deletes it. Add "afterwards, clean up with a DELETE request to ..." right after this line.`);
    }
    // A scenario about one unknown id: everything else must be real, or the API may refuse it for another reason.
    if (scenario && UNKNOWN_CASE.test(scenario) && new Set(madeUp.map((m) => m.value)).size > 1) {
      problems.push(`${file}: Scenario "${scenario}" writes ${madeUp.length} ids by hand (${madeUp.map((m) => `"${m.value}" on line ${m.line + 1}`).join(", ")}). A corner case changes one thing: keep the one made-up id this scenario is about, and get the others from a response (save them), so the API can't refuse the request for another reason.`);
    }
    if (scenario) {
      const tags = [...featureTags, ...scenarioTags];
      const bugTags = tags.filter((t) => /^@bug-\d+$/.test(t));
      if (tags.includes("@fail") && !bugTags.length) problems.push(`${file}: Scenario "${scenario}" is tagged @fail with no @bug-N. A known bug needs its number from bugs.md (use report_bug).`);
      // A @fail scenario hides every step after the one that fails: the bug's request must be its last request.
      for (const t of bugTags) {
        const endpoint = bugEndpoint.get(Number(t.slice(5)));
        const at = requestsInScenario.map((r) => r.endpoint).lastIndexOf(endpoint ?? "");
        if (endpoint && at >= 0 && at < requestsInScenario.length - 1) {
          problems.push(`${file}: Scenario "${scenario}" is tagged @fail ${t}, so every step after ${endpoint} is hidden: if one of them breaks, nobody sees it. Give the bug its own short scenario that ends with the check that fails, tag that one @fail ${t}, and in this scenario check only the status of ${endpoint}.`);
        }
      }
      for (const t of bugTags) {
        if (!bugs.includes(Number(t.slice(5)))) problems.push(`${file}: Scenario "${scenario}" is tagged ${t}, but bugs.md has no "## Bug ${t.slice(5)}:". Use report_bug first.`);
        if (!tags.includes("@fail")) problems.push(`${file}: Scenario "${scenario}" is tagged ${t} without @fail.`);
      }
    }
    saved = []; cleanups = []; madeUp = []; requestsInScenario = []; op = undefined; status = undefined;
  }

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("@")) { pendingTags.push(...trimmed.split(/\s+/).filter((t) => t.startsWith("@"))); return; }
    if (/^Feature:/.test(trimmed)) { featureTags = pendingTags; pendingTags = []; return; }
    if (/^(Scenario|Scenario Outline|Background|Rule):/.test(trimmed)) {
      endScenario();
      scenario = trimmed.replace(/^[^:]+:\s*/, ""); scenarioTags = pendingTags; pendingTags = [];
      if (/(^|\s)@[\w-]+/.test(scenario)) problems.push(`${where(i)}: tags go on their own line above "Scenario:", not in its name. Like this:\n  @fail @bug-1\n  Scenario: ${scenario.replace(/(^|\s)@[\w-]+/g, "").trim()}`);
      return;
    }
    const m = line.match(STEP_LINE);
    if (!m) return;
    const sentence = m[2];
    const tries = [sentence, sentence.replace(/<[^>]+>/g, "1")];                 // Scenario Outline: <status> is a number
    const matched = catalog.find((_, k) => tries.some((t) => steps[k].test(t)));
    if (matched?.arg) {                                                         // a table or a """ block must follow
      const next = lines.slice(i + 1).find((l) => l.trim() !== "")?.trim() ?? "";
      const has = next.startsWith("|") ? "table" : next.startsWith('"""') || next.startsWith("```") ? "docstring" : undefined;
      if (has !== matched.arg) {
        const other = matched.arg === "docstring" && has === "table" ? ' For field | value rows, use "the request body fields are:".' : "";
        problems.push(`${where(i)}: "${sentence}" takes ${matched.arg === "table" ? "a table (| field | value |)" : 'a """ block (e.g. JSON)'} below it, not ${has === "table" ? "a table" : has === "docstring" ? 'a """ block' : "nothing"}.${other}`);
      }
    }
    if (!matched) problems.push(`${where(i)}: no step matches "${sentence}".${closestStep(sentence, stepTexts)}`);

    const req = line.match(REQUEST_STEP);
    if (req) {
      closeBlock();
      bodyUnchecked();
      op = findOperation(ops, req[1], req[2]); status = undefined;
      pendingBody = op ? { op, line: i } : undefined;
      lastRequest = op ? { op, line: i, hadBody: bodySet } : undefined;
      bodySet = false;
      // A fixed id in the path, outside an "unknown id" scenario: ids change when the server's data is reset.
      if (op) for (const p of pathParams(op, req[2])) if (!p.value.includes("{")) madeUp.push({ line: i, value: p.value });
      if (op && !UNKNOWN_CASE.test(scenario)) {
        for (const p of pathParams(op, req[2])) {
          if (!p.value.includes("{")) problems.push(`${where(i)}: "${p.value}" is a fixed ${p.name} in the path. Get it from a response and save it ({${p.name}}), so the test works on any data. A made-up id belongs only in a scenario about an unknown id (say so in its name).`);
        }
      }
      if (op) requestsInScenario.push({ endpoint: op.endpoint, line: i });
      if (!op) problems.push(`${where(i)}: no endpoint in the Swagger file matches ${req[1].toUpperCase()} "${req[2]}". Find it with search_api_docs.`);
      previousStep = sentence;
      return;
    }

    const st = sentence.match(/^the response status is (\d+)$/) ?? sentence.match(/^the response status is one of "([^"]+)"$/);
    if (st && op) {
      const codes = st[1].split(/[,\s]+/).filter(Boolean).map(Number);
      status = codes[0];
      if (!String(status).startsWith("2")) pendingBody = undefined;           // an error answer: its body isn't the documented one
      // A corner case changes one thing: the rest of the request must be valid, or the error comes from something else.
      if (lastRequest && lastRequest.op === op && !lastRequest.hadBody && status >= 400 && ![400, 422].includes(status)) {
        const required = resolve(op.body?.schema ?? {})?.required ?? [];
        if (required.length) problems.push(`${where(lastRequest.line)}: this request has no body, but the card of ${op.endpoint} requires ${required.join(", ")}. Send a valid body, so the only thing wrong is what this scenario tests (otherwise the API may answer 422 for the missing body, not ${status}).`);
      }
      const listed = op.responses.map((r) => r.code);
      for (const c of codes) {
        const general = generalProblem(op, c, task);
        if (general) problems.push(`${where(i)}: ${general}`);
        if (!listed.includes(String(c)) && !listed.includes("default")) {
          problems.push(`${where(i)}: status ${c} isn't on the card of ${op.endpoint} (it lists ${listed.join(", ") || "nothing"}). Only expect what the card says. If the API really answers ${c}, that's a question for the human, not an expectation.`);
        }
      }
    }

    if (/^the request body/.test(sentence)) {
      bodySet = true;
      {
        // the step's own value, or its table / """ block below it, up to the next step
        const block = [sentence, ...lines.slice(i + 1, lines.findIndex((l, k) => k > i && STEP_LINE.test(l) && !/^\s*\|/.test(l)) >>> 0)].join("\n");
        for (const m of block.matchAll(/"?(\w*id)"?\s*[:|]\s*"?([^"|,\s}]+)"?/gi)) {
          if (ID_LIKE.test(m[2])) madeUp.push({ line: i, value: m[2] });
          if (ID_LIKE.test(m[2]) && !UNKNOWN_CASE.test(scenario)) problems.push(`${where(i)}: ${m[1]} "${m[2]}" is a fixed id from the server. Ids change when the data is reset: get it from a response and save it, then use {${m[1].replace(/_(\w)/g, (_, c) => c.toUpperCase())}}.`);
        }
      }
    }
    if (/^(the response field|every item in the response|the response matches|the response is a list|the response list has|I save the response)/.test(sentence)) pendingBody = undefined;
    const save = sentence.match(/^I save the response field "([^"]+)" as "([^"]+)"$/);
    if (save) saved.push({ name: save[2], afterPost: op?.method === "POST" ? op : undefined, line: i });

    const clean = sentence.match(/^afterwards, clean up with an? (\w+) request to "([^"]+)"( with the header "[^"]+" set to "[^"]+")?$/);
    if (clean) {
      const cleanOp = findOperation(ops, clean[1], clean[2]);
      if (cleanOp?.security.length && !clean[3]) problems.push(`${where(i)}: ${cleanOp.endpoint} needs a login (the card says Auth: ${cleanOp.security.join(", ")}), so this clean-up would be refused. Use: afterwards, clean up with a ${clean[1]} request to "${clean[2]}" with the header "Authorization" set to "Bearer {token}".`);
      clean.splice(1, 1);                                         // from here on, clean[1] is the path
      const names = [...clean[1].matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
      const prev = previousStep.match(/^I save the response field "[^"]+" as "([^"]+)"$/);
      if (names.length && (!prev || !names.includes(prev[1]))) {
        problems.push(`${where(i)}: register the clean-up right after the step that saves {${names[names.length - 1]}}, so it still runs when a step in between fails.`);
      }
      if (cleanups.includes(clean[1])) problems.push(`${where(i)}: this scenario already cleans up "${clean[1]}". Once is enough.`);
      cleanups.push(clean[1]);
    }

    // Passwords and tokens never go in a test file: they come from .env.
    if (/^(the request body|the request header)/.test(sentence)) {
      const block = [sentence, ...lines.slice(i + 1, lines.findIndex((l, k) => k > i && STEP_LINE.test(l) && !/^\s*\|/.test(l)) >>> 0)].join("\n");
      const secret = block.match(/"?(\w*(?:password|passwd|secret|token|api[_-]?key)\w*)"?\s*[:|]\s*"?([^"|,\s}][^"|,}]*?)"?\s*(?:[,}|]|$)/im)
        ?? sentence.match(/^the request header "([^"]+)" is "((?:Bearer|Basic) (?!\{)[^"]+)"$/);
      if (secret && !secret[2].trim().startsWith("{")) problems.push(`${where(i)}: ${secret[1]} is written in the test. Passwords and tokens never go in a test file: the human puts them in .env (e.g. ADMIN_PASSWORD=...), and the test uses {env:ADMIN_PASSWORD}. Say in your plan which .env values the human must add.`);
    }

    const exact = sentence.match(/^the response field "([^"]+)" (?:is|has an item with "([^"]+)" =) "([^"]*)"$/);
    if (exact && ID_LIKE.test(exact[3]) && !UNKNOWN_CASE.test(scenario)) {
      problems.push(`${where(i)}: "${exact[3]}" is a fixed id from the server. Ids change when the data is reset: compare with a saved value ({productId}) or check another field.`);
    }
    // A bug needs a promise of the docs. The text of a response line ("200: Item added") describes it; it isn't its value.
    const isBugScenario = [...featureTags, ...scenarioTags].includes("@fail");
    if (exact && !exact[2] && op && isBugScenario && !exact[3].includes("{") && !/^(true|false|-?\d+(\.\d+)?)$/.test(exact[3])) {
      const node = fieldSchema(spec, successSchema(op, status), exact[1]);
      if (node && !node.enum && node.const === undefined) {
        problems.push(`${where(i)}: the docs don't promise the text "${exact[3]}" for ${exact[1]} (it has no listed values${node.example !== undefined ? `; its example "${node.example}" only shows what a value looks like` : ""}). A response line like "Response 200: ${exact[3]}" describes the answer; it isn't its value. A bug needs a real promise: a documented field missing, a wrong type, a wrong status, or a value outside the listed ones.`);
      }
    }

    // Fields the test checks: are they in the docs of this response?
    const f = sentence.match(/^(?:the response field|every item in the response field) "([^"]+)"/);
    if (f && op && !/does not exist$/.test(sentence)) {
      // After a weak schema on the items of a list, only a check on those items counts ("data" has an item with ..., "data.0.name").
      if (!/^every item/.test(sentence)) checkedInBlock.push(/has an item with/.test(sentence) ? `${f[1]}[]` : f[1]);
      const schema = successSchema(op, status);
      const known = documented(spec, schema, f[1]) === true;
      if (!known) notInDocs.add(`${op.endpoint} → ${status ?? "2xx"}: field "${f[1]}"`);
      if (!status || String(status).startsWith("2")) {
        blockFields.op = op; blockFields.status = status; blockFields.line ||= i;
        if (known) blockFields.documented++; else blockFields.other.push(f[1]);
      }
    }
    if (op && (/^the response (is a list|list has an item)/.test(sentence) || /^every item in the response list/.test(sentence))) {
      const body = resolve(successSchema(op, status) ?? {});
      if (body?.type && body.type !== "array") {
        const lists = Object.entries<any>(body.properties ?? {}).filter(([, p]) => resolve(p)?.type === "array").map(([n]) => n);
        problems.push(`${where(i)}: the response of ${op.endpoint} is an object, not a list${lists.length ? `; its list is in the field "${lists[0]}". Use the step with: the response field "${lists[0]}" ...` : "."}`);
      }
    }

    if (/^(the response matches the|every item in the response)/.test(sentence)) blockFields.documented++;   // a schema check is a check of the docs
    const byName = sentence.match(/^the response matches the "([^"]+)" schema$/);
    if (byName && op) {
      const raw = successSchema(op, status);
      const name = refName(raw?.$ref);
      const body = resolve(raw);
      const listField = Object.entries<any>(body?.properties ?? {}).find(([, p]) => refName(resolve(p)?.items?.$ref) === byName[1]);
      if (listField) problems.push(`${where(i)}: the response is an object; "${byName[1]}" describes each item of its field "${listField[0]}". Use: every item in the response field "${listField[0]}" matches the schema file "${schemaFileName(byName[1])}".`);
      else if (name && name !== byName[1]) problems.push(`${where(i)}: the card says this response is ${name}, not ${byName[1]}.`);
    }
    const sf = sentence.match(/^(?:the response matches the schema file|every item in the response (?:list|field "[^"]+") matches the schema file) "([^"]+)"$/);
    if (sf) {
      const path = join(ROOT, "schemas", sf[1]);
      if (sf[1].includes("/")) problems.push(`${where(i)}: write only the file name, without a folder: "${sf[1].split("/").pop()}".`);
      else if (!existsSync(path)) problems.push(`${where(i)}: there is no schemas/${sf[1]}. Use list_files on schemas/.`);
      else {
        const stored = JSON.parse(readFileSync(path, "utf8"));
        if (!stored.required?.length) {
          const listField = /every item in the response field "([^"]+)"/.exec(sentence)?.[1];
          weakSchema = { file: sf[1], line: i, field: listField };
        }
        if (op) {
          const raw = successSchema(op, status);
          const item = /every item in the response field "([^"]+)"/.exec(sentence)?.[1];
          const target = item ? resolve(raw)?.properties?.[item]?.items : /every item in the response list/.test(sentence) ? resolve(raw)?.items : raw;
          const name = refName(target?.$ref);
          if (name && schemaFileName(name) !== sf[1] && existsSync(join(ROOT, "schemas", schemaFileName(name)))) {
            problems.push(`${where(i)}: the card says this is ${name}, so check it with "${schemaFileName(name)}", not "${sf[1]}".`);
          }
          if (!name && !item && !/every item in the response list/.test(sentence)) {
            const body = resolve(raw);
            const listField = Object.entries<any>(body?.properties ?? {}).find(([, p]) => schemaFileName(refName(resolve(p)?.items?.$ref) ?? "") === sf[1]);
            if (listField) problems.push(`${where(i)}: the response is an object; "${sf[1]}" describes each item of its field "${listField[0]}". Use: every item in the response field "${listField[0]}" matches the schema file "${sf[1]}".`);
          }
        }
      }
    }
    previousStep = sentence;
  });
  endScenario();
  return { problems, notInDocs: [...notInDocs] };
}

// A step file: every file it imports must exist (steps/ is one level below the project, steps/common/ two).
export function checkStepFile(file: string, text: string): CheckResult {
  const problems: string[] = [];
  if (!/\b(Given|When|Then)\(/.test(text)) problems.push(`${file} has no steps. Only write a step file when you add a step.`);
  for (const m of text.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
    if (!existsSync(join(ROOT, dirname(file), m[1]))) problems.push(`${file}: the import "${m[1]}" points to a file that doesn't exist (from ${dirname(file)}/).`);
  }
  return { problems, notInDocs: [] };
}

export { generalProblem };
