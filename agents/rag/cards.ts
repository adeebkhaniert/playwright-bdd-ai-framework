// Turn every endpoint of the Swagger file into a small, readable "card" of text.
// The cards are what the AI reads: the chatbot answers from them, the test agent tests from them,
// and the triage note checks failures against them. Works for any OpenAPI 3 or Swagger 2.0 file.
import type { Spec } from "../../src/utils/swagger.ts";
import { refName, schemaFileName } from "../../src/utils/schema-export.ts";
import { operations, makeResolver } from "./operations.ts";

export type Card = { id: number; endpoint: string; text: string };
export type Note = { date: string; note: string };

// extras: the stored schema files in schemas/ (so a card can name the file that checks a response),
// and your team's notes for an endpoint (api-notes.json), for what the Swagger file doesn't say yet.
export type CardExtras = { schemaFiles?: string[]; notes?: Record<string, Note[]> };

export function makeCards(spec: Spec, extras: CardExtras = {}): Card[] {
  const { resolve, flatten } = makeResolver(spec.raw);
  const stored = new Set(extras.schemaFiles ?? []);
  const fileOf = (name?: string) => (name && stored.has(schemaFileName(name)) ? schemaFileName(name) : undefined);

  // "string", "list of ProductResponse", "Pet" ... A linked schema keeps its name, so the AI can find its schema file.
  function typeOf(raw: any): string {
    const p = resolve(raw);
    if (!p) return "any";
    if (p.type === "array") return `list of ${typeOf(p.items)}`;
    if (p.oneOf || p.anyOf) return (p.oneOf ?? p.anyOf).map(typeOf).join(" or ");
    if (refName(raw?.$ref) && (p.type === "object" || p.properties || !p.type)) return refName(raw.$ref)!;
    if (Array.isArray(p.type)) return p.type.join(" or ");
    return p.type ?? (p.properties ? "object" : "any");
  }

  function allowedValues(p: any): string {
    const values = p?.enum ?? p?.schema?.enum ?? p?.items?.enum ?? p?.schema?.items?.enum ?? resolve(p?.schema)?.enum;
    return values ? ` (one of: ${values.join(", ")})` : "";
  }

  // One line per field. A list of linked items says which stored schema file checks each item.
  function fields(schema: any): string[] {
    const s = flatten(schema);
    const required: string[] = s?.required ?? [];
    return Object.entries<any>(s?.properties ?? {}).map(([name, raw]) => {
      const p = resolve(raw);
      const allowed = p?.enum ? `, one of: ${p.enum.join(", ")}` : "";
      const itemFile = p?.type === "array" ? fileOf(refName(p.items?.$ref)) : undefined;
      const check = itemFile ? `; each item: schemas/${itemFile}` : fileOf(refName(raw?.$ref)) ? `; schemas/${fileOf(refName(raw.$ref))}` : "";
      return `  - ${name} (${typeOf(raw)}, ${required.includes(name) ? "required" : "optional"}${allowed}${check})`;
    });
  }

  // The shape of a body in one sentence, so nobody treats a page of results as a list.
  function shape(raw: any): string[] {
    const s = flatten(raw);
    if (!s) return [];
    if (s.type === "array") {
      const file = fileOf(refName(s.items?.$ref));
      return [`  It is a list. Each item is ${typeOf(s.items)}${file ? ` (stored schema: schemas/${file})` : ""}:`, ...fields(s.items).map((l) => "  " + l)];
    }
    const described = fields(raw);
    if (!described.length) return [];
    const file = fileOf(refName(raw?.$ref));
    const lists = Object.entries<any>(s.properties ?? {}).filter(([, p]) => resolve(p)?.type === "array").map(([n]) => `"${n}"`);
    const kind = refName(raw?.$ref) ? `${refName(raw.$ref)}${file ? ` (stored schema: schemas/${file})` : ""}` : "an object";
    const note = lists.length ? `, not a list: its list${lists.length > 1 ? "s are" : " is"} in the field ${lists.join(", ")}` : "";
    return [`  It is ${kind}${note}. Fields:`, ...described];
  }

  const cards: Card[] = [];
  for (const op of operations(spec)) {
    const lines = op.summary ? [op.endpoint, `Summary: ${op.summary}`] : [op.endpoint];   // some APIs have no summaries
    if (op.description && op.description !== op.summary) lines.push(`Description: ${op.description.trim()}`);
    if (op.tags?.length) lines.push(`Tags: ${op.tags.join(", ")}`);
    if (op.deprecated) lines.push("Deprecated: yes");
    for (const p of op.parameters) {
      lines.push(`Parameter: ${p.name} (in ${p.in}, ${p.required ? "required" : "optional"}) ${(p.description ?? "").trim()}${allowedValues(p)}`.trimEnd());
    }
    if (op.body?.schema) lines.push(`Request body (${op.body.type}):`, ...fields(op.body.schema));
    if (op.security?.length) lines.push(`Auth: ${op.security.join(" or ")}`);
    for (const r of op.responses) lines.push(`Response ${r.code}: ${r.description}${r.general ? ` (a general line of this API, ${r.general})` : ""}`);
    // What a successful call sends back (first 2xx response that describes a body)
    for (const r of op.responses) {
      if (!r.code.startsWith("2") || !r.schema) continue;
      const described = shape(r.schema);
      if (described.length) { lines.push(`Response ${r.code} body:`, ...described); break; }
    }
    for (const n of extras.notes?.[op.endpoint] ?? []) lines.push(`Team note (${n.date}, not in the Swagger file): ${n.note}`);
    cards.push({ id: cards.length + 1, endpoint: op.endpoint, text: lines.join("\n") });
  }
  return cards;
}
