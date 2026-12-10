// What changed in the API, and which of our tests and stored schemas it touches. Plain code, no AI:
// it compares the cards of your last "npm run setup" with the Swagger file as it is now.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../../framework.config.ts";
import { config } from "../ai/config.ts";
import type { Spec } from "../../src/utils/swagger.ts";
import { exportSchema, sameContract, schemaFileName, swaggerSchemas } from "../../src/utils/schema-export.ts";
import type { Card } from "../rag/cards.ts";
import { operations } from "../rag/operations.ts";
import { projectCards } from "../rag/project-cards.ts";
import { findOperation, REQUEST_STEP } from "../rag/match.ts";

export type CardChange = { endpoint: string; kind: "new" | "removed" | "changed"; removed: string[]; added: string[] };

const readCards = (file: string): Card[] | undefined => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);

// "(a general line of this API, on 36 of 46 endpoints)" -> "(a general line of this API)": the tally changes whenever
// endpoints are added anywhere, but that is no change to this endpoint.
const steady = (text: string) => text.replace(/\(a general line of this API, on \d+ of \d+ endpoints\)/g, "(a general line of this API)");

export function compareCards(before: Card[], after: Card[]): CardChange[] {
  const old = new Map(before.map((c) => [c.endpoint, steady(c.text)]));
  const now = new Map(after.map((c) => [c.endpoint, steady(c.text)]));
  const changes: CardChange[] = [];
  for (const [endpoint, text] of now) {
    const was = old.get(endpoint);
    if (was === undefined) { changes.push({ endpoint, kind: "new", removed: [], added: text.split("\n").slice(1) }); continue; }
    if (was === text) continue;
    const a = was.split("\n"), b = text.split("\n");
    changes.push({ endpoint, kind: "changed", removed: a.filter((l) => !b.includes(l)), added: b.filter((l) => !a.includes(l)) });
  }
  for (const [endpoint, text] of old) {
    if (!now.has(endpoint)) changes.push({ endpoint, kind: "removed", removed: text.split("\n").slice(1), added: [] });
  }
  return changes;
}

// The changes the last setup found (its cards vs the ones before), or undefined if there was no setup before.
export function cardChanges(): CardChange[] | undefined {
  const before = readCards(join(config.dataDir, "cards.previous.json"));
  const after = readCards(join(config.dataDir, "cards.json"));
  return before && after ? compareCards(before, after) : undefined;
}

// The Swagger file as it is now, against the cards of the last setup. If they're the same, the setup already
// ran on the new file: then what that setup changed.
export function currentChanges(spec: Spec): { changes: CardChange[]; since: string } {
  const last = readCards(join(config.dataDir, "cards.json"));
  if (!last) return { changes: [], since: "no setup yet: run npm run setup first" };
  const now = compareCards(last, projectCards(spec));
  if (now.length) return { changes: now, since: "your last npm run setup (the Swagger file changed after it)" };
  return { changes: cardChanges() ?? [], since: "the setup before your last one" };
}

function featureFiles(dir = join(ROOT, "features")): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? featureFiles(join(dir, e.name)) : e.name.endsWith(".feature") ? [join(dir, e.name)] : []);
}

// The scenarios that send a request to this endpoint: "features/carts/cart.feature, line 12 (Scenario: ...)"
export function testsUsing(spec: Spec, endpoint: string): string[] {
  const ops = operations(spec);
  const out: string[] = [];
  for (const file of featureFiles()) {
    let scenario = "";
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      const title = line.match(/^\s*Scenario(?: Outline)?:\s*(.+)$/);
      if (title) scenario = title[1].trim();
      const req = line.match(REQUEST_STEP);
      if (req && findOperation(ops, req[1], req[2])?.endpoint === endpoint) {
        out.push(`${relative(ROOT, file)}, line ${i + 1} (Scenario: ${scenario})`);
      }
    });
  }
  return out;
}

// Field by field: what's different between a stored schema file and the Swagger file's schema.
function schemaDiff(stored: any, fresh: any, where = ""): string[] {
  const out: string[] = [];
  const t = (s: any) => (s?.type ? JSON.stringify(s.type).replace(/"/g, "") : s?.properties ? "object" : "any");
  if (t(stored) !== t(fresh)) out.push(`${where || "(the body)"}: type ${t(stored)} -> ${t(fresh)}`);
  const req = (s: any) => new Set<string>(s?.required ?? []);
  const p1 = stored?.properties ?? {}, p2 = fresh?.properties ?? {};
  for (const name of new Set([...Object.keys(p1), ...Object.keys(p2)])) {
    const path = where ? `${where}.${name}` : name;
    if (!(name in p2)) { out.push(`${path}: removed`); continue; }
    if (!(name in p1)) { out.push(`${path}: new field (${t(p2[name])}${req(fresh).has(name) ? ", required" : ""})`); continue; }
    if (req(stored).has(name) !== req(fresh).has(name)) out.push(`${path}: now ${req(fresh).has(name) ? "required" : "optional"}`);
    out.push(...schemaDiff(p1[name], p2[name], path));
  }
  if (stored?.items || fresh?.items) out.push(...schemaDiff(stored?.items, fresh?.items, `${where}[]`));
  return out;
}

// Stored schema files (schemas/) that no longer match the Swagger file, with what's different.
export function schemaDrift(spec: Spec): { file: string; diff: string[] }[] {
  const dir = join(ROOT, "schemas");
  const out: { file: string; diff: string[] }[] = [];
  for (const name of Object.keys(swaggerSchemas(spec))) {
    const file = join(dir, schemaFileName(name));
    if (!existsSync(file)) continue;
    const stored = JSON.parse(readFileSync(file, "utf8"));
    const fresh = exportSchema(spec, name);
    if (!sameContract(stored, fresh)) out.push({ file: `schemas/${schemaFileName(name)}`, diff: schemaDiff(stored, fresh) });
  }
  return out;
}

// The schema files our features use: "... matches the schema file "x.schema.json""
function schemaFilesUsed(): Set<string> {
  const used = new Set<string>();
  for (const file of featureFiles()) for (const m of readFileSync(file, "utf8").matchAll(/schema file "([^"]+)"/g)) used.add(m[1]);
  return used;
}

// The whole report as text: for you (npm run changes) and for the test agent (its api_changes tool).
// First what touches our tests, in full; then the rest, one line each.
export function changeReport(spec: Spec): string {
  const { changes, since } = currentChanges(spec);
  const drift = schemaDrift(spec);
  const lines = [`API: ${spec.title} ${spec.version}. Compared with ${since}.`];
  if (!changes.length && !drift.length) return lines.concat("No changes found.").join("\n");
  const label = { new: "NEW", removed: "REMOVED", changed: "CHANGED" } as const;
  const detail = (c: CardChange) => {
    const out = [`${label[c.kind]}  ${c.endpoint}`];
    for (const l of c.removed) out.push(`   was: ${l.trim()}`);
    for (const l of c.added) out.push(`   now: ${l.trim()}`);
    return out;
  };
  const used = new Map(changes.map((c) => [c.endpoint, c.kind === "new" ? [] : testsUsing(spec, c.endpoint)]));
  const touching = changes.filter((c) => used.get(c.endpoint)!.length);
  const filesUsed = schemaFilesUsed();
  const driftUsed = drift.filter((d) => filesUsed.has(d.file.replace(/^schemas\//, "")));

  lines.push("", `1. CHANGES THAT TOUCH OUR TESTS (${touching.length} endpoint(s), ${driftUsed.length} stored schema file(s))`);
  if (!touching.length && !driftUsed.length) lines.push("   none");
  for (const c of touching) {
    lines.push("", ...detail(c), "   Used by our tests:", ...used.get(c.endpoint)!.map((u) => `     - ${u}`));
  }
  for (const d of driftUsed) {
    lines.push("", `SCHEMA FILE ${d.file} (used by our tests) no longer matches the Swagger file:`, ...d.diff.slice(0, 15).map((l) => `     - ${l}`),
      ...(d.diff.length > 15 ? [`     - ... and ${d.diff.length - 15} more`] : []));
  }

  const others = changes.filter((c) => !used.get(c.endpoint)!.length);
  const changedOthers = others.filter((c) => c.kind === "changed");
  const newOnes = others.filter((c) => c.kind === "new");
  const removed = others.filter((c) => c.kind === "removed");
  lines.push("", `2. OTHER CHANGES (no test of ours uses these yet)`);
  if (changedOthers.length) lines.push(`   Changed (${changedOthers.length}):`, ...changedOthers.map((c) => `     - ${c.endpoint}: ${c.added.concat(c.removed).length} line(s) of its card. read_card for the details.`));
  if (newOnes.length) lines.push(`   New (${newOnes.length}): ${newOnes.map((c) => c.endpoint).join(", ")}`);
  if (removed.length) lines.push(`   Removed (${removed.length}): ${removed.map((c) => c.endpoint).join(", ")}`);
  const driftOther = drift.filter((d) => !driftUsed.includes(d));
  if (driftOther.length) lines.push(`   Stored schema files that no longer match, not used by our tests (${driftOther.length}): ${driftOther.map((d) => d.file.replace(/^schemas\//, "")).join(", ")}`);
  lines.push("", "Stored schema files are your contract: only a human approves a change (in the agent's plan).");
  return lines.join("\n");
}
