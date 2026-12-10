// Every endpoint of a Swagger file, read once into a simple list: parameters, body, responses and auth.
// The cards are written from it, and the test agent's checks use it to know what an endpoint documents.
import type { Spec } from "../../src/utils/swagger.ts";

export type Param = { name: string; in: string; required: boolean; description?: string; schema?: any; enum?: string[]; items?: any };
export type Operation = {
  endpoint: string; method: string; path: string;
  summary?: string; description?: string; tags?: string[]; deprecated?: boolean;
  parameters: Param[];
  body?: { type: string; schema: any };
  security?: string[];                                     // e.g. ["apiAuth"]; empty = no login needed
  responses: { code: string; description: string; schema?: any; general?: string }[];
};

const METHODS = ["get", "put", "post", "delete", "patch", "head", "options", "trace"];

export function makeResolver(root: any) {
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
  return { resolve, flatten };
}

// OpenAPI 3 keeps bodies under "content"; prefer JSON, otherwise take the first type listed.
function contentSchema(content: any): { type: string; schema: any } | undefined {
  if (!content) return undefined;
  const type = content["application/json"] ? "application/json" : Object.keys(content)[0];
  return type ? { type, schema: content[type]?.schema } : undefined;
}

export function operations(spec: Spec): Operation[] {
  const root = spec.raw;
  const { resolve } = makeResolver(root);
  const out: Operation[] = [];
  for (const [path, item] of Object.entries<any>(root.paths ?? {})) {
    const pathItem = resolve(item);
    for (const method of METHODS) {
      const op = pathItem?.[method];
      if (!op) continue;
      // Parameters can be set on the whole path and on the method; the method's own win.
      const params = new Map<string, any>();
      for (const raw of [...(pathItem.parameters ?? []), ...(op.parameters ?? [])]) {
        const p = resolve(raw);
        if (p) params.set(`${p.in}:${p.name}`, p);
      }
      let body = contentSchema(resolve(op.requestBody)?.content);
      const parameters: Param[] = [];
      for (const p of params.values()) {
        if (p.in === "body") { body = { type: "application/json", schema: p.schema }; continue; }   // Swagger 2.0
        parameters.push({ ...p, required: !!p.required });
      }
      const security = (op.security ?? root.security ?? []).map((s: any) => Object.keys(s).join(" + ") || "none")
        .filter((s: string) => s !== "none");
      const responses = Object.entries<any>(op.responses ?? {}).map(([code, raw]) => {
        const r = resolve(raw);
        return { code, description: (r?.description ?? "").trim(), schema: r?.schema ?? contentSchema(r?.content)?.schema };
      });
      out.push({
        endpoint: `${method.toUpperCase()} ${path}`, method: method.toUpperCase(), path,
        summary: op.summary ?? op.operationId, description: op.description, tags: op.tags, deprecated: op.deprecated,
        parameters, body, security, responses,
      });
    }
  }
  // A response line that most endpoints share word for word ("404: Returns when the resource is not found") is a
  // general line of the API, not a promise about one case. We mark it, so nobody tests a search for a 404.
  const seen = new Map<string, number>();
  for (const op of out) for (const r of op.responses) seen.set(`${r.code} ${r.description}`, (seen.get(`${r.code} ${r.description}`) ?? 0) + 1);
  const many = Math.max(5, Math.ceil(out.length * 0.4));
  for (const op of out) for (const r of op.responses) {
    const count = seen.get(`${r.code} ${r.description}`)!;
    if (count >= many && !r.code.startsWith("2")) r.general = `on ${count} of ${out.length} endpoints`;
  }
  return out;
}
