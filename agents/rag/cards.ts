// Turn every endpoint of the Swagger file into a small, readable "card" of text.
// The cards are what the AI reads: the chatbot answers from them, the test agent tests from them,
// and the triage note checks failures against them. Works for any OpenAPI 3 or Swagger 2.0 file.
import type { Spec } from "../../src/utils/swagger.ts";

export type Card = { id: number; endpoint: string; text: string };

const METHODS = ["get", "put", "post", "delete", "patch", "head", "options", "trace"];

export function makeCards(spec: Spec): Card[] {
  const root = spec.raw;

  // Follow a link like "#/components/schemas/Pet" (OpenAPI 3) or "#/definitions/Pet" (Swagger 2.0).
  function resolve(item: any, depth = 0): any {
    if (!item?.$ref || depth > 10) return item;
    if (!item.$ref.startsWith("#/")) return item;              // links to other files aren't followed
    const target = item.$ref.slice(2).split("/").reduce((node: any, key: string) => node?.[key.replace(/~1/g, "/").replace(/~0/g, "~")], root);
    return resolve(target, depth + 1);
  }

  // Combine "allOf" parts into one object, so their fields show up together.
  function flatten(schema: any): any {
    const s = resolve(schema);
    if (!s?.allOf) return s;
    const parts = s.allOf.map(flatten);
    return {
      ...s,
      properties: Object.assign({}, ...parts.map((p: any) => p?.properties ?? {}), s.properties ?? {}),
      required: parts.flatMap((p: any) => p?.required ?? []).concat(s.required ?? []),
    };
  }

  function typeOf(raw: any): string {
    const p = resolve(raw);
    if (!p) return "any";
    if (p.type === "array") return `list of ${typeOf(p.items)}`;
    if (p.oneOf || p.anyOf) return (p.oneOf ?? p.anyOf).map(typeOf).join(" or ");
    if (raw?.$ref && !p.type) return raw.$ref.split("/").pop();
    return p.type ?? (p.properties ? "object" : "any");
  }

  function allowedValues(p: any): string {
    const values = p?.enum ?? p?.schema?.enum ?? p?.items?.enum ?? p?.schema?.items?.enum ?? resolve(p?.schema)?.enum;
    return values ? ` (one of: ${values.join(", ")})` : "";
  }

  // Describe the fields of a body, one line per field.
  function fields(schema: any): string[] {
    const s = flatten(schema);
    if (s?.type === "array") return ["  (a list, each item with:)", ...fields(s.items)];
    const required: string[] = s?.required ?? [];
    return Object.entries<any>(s?.properties ?? {}).map(([name, raw]) => {
      const p = resolve(raw);
      const allowed = p?.enum ? `, one of: ${p.enum.join(", ")}` : "";
      return `  - ${name} (${typeOf(raw)}, ${required.includes(name) ? "required" : "optional"}${allowed})`;
    });
  }

  // OpenAPI 3 keeps bodies under "content"; prefer JSON, otherwise take the first type listed.
  function contentSchema(content: any): { type: string; schema: any } | undefined {
    if (!content) return undefined;
    const type = content["application/json"] ? "application/json" : Object.keys(content)[0];
    return type ? { type, schema: content[type]?.schema } : undefined;
  }

  const cards: Card[] = [];
  for (const [path, item] of Object.entries<any>(root.paths ?? {})) {
    const pathItem = resolve(item);
    for (const method of METHODS) {
      const op = pathItem?.[method];
      if (!op) continue;
      const endpoint = `${method.toUpperCase()} ${path}`;
      const summary = op.summary ?? op.operationId;
      const lines = summary ? [endpoint, `Summary: ${summary}`] : [endpoint];   // some APIs have no summaries
      if (op.description && op.description !== op.summary) lines.push(`Description: ${op.description.trim()}`);
      if (op.tags?.length) lines.push(`Tags: ${op.tags.join(", ")}`);
      if (op.deprecated) lines.push("Deprecated: yes");

      // Parameters can be set on the whole path and on the method; the method's own win.
      const params = new Map<string, any>();
      for (const raw of [...(pathItem.parameters ?? []), ...(op.parameters ?? [])]) {
        const p = resolve(raw);
        if (p) params.set(`${p.in}:${p.name}`, p);
      }
      let body = contentSchema(resolve(op.requestBody)?.content);
      for (const p of params.values()) {
        if (p.in === "body") { body = { type: "application/json", schema: p.schema }; continue; }   // Swagger 2.0
        lines.push(`Parameter: ${p.name} (in ${p.in}, ${p.required ? "required" : "optional"}) ${(p.description ?? "").trim()}${allowedValues(p)}`.trimEnd());
      }
      if (body?.schema) lines.push(`Request body (${body.type}):`, ...fields(body.schema));

      const security = op.security ?? root.security;
      if (security?.length) lines.push(`Auth: ${security.map((s: any) => Object.keys(s).join(" + ") || "none").join(" or ")}`);

      for (const [code, raw] of Object.entries<any>(op.responses ?? {})) {
        lines.push(`Response ${code}: ${(resolve(raw)?.description ?? "").trim()}`);
      }
      // What a successful call sends back (first 2xx response that describes a body)
      for (const [code, raw] of Object.entries<any>(op.responses ?? {})) {
        if (!code.startsWith("2")) continue;
        const r = resolve(raw);
        const schema = r?.schema ?? contentSchema(r?.content)?.schema;           // Swagger 2.0 / OpenAPI 3
        const described = fields(schema);
        if (described.length) { lines.push(`Response ${code} body:`, ...described); break; }
      }
      cards.push({ id: cards.length + 1, endpoint, text: lines.join("\n") });
    }
  }
  return cards;
}
