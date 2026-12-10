// The schemas of the Swagger file as stand-alone JSON Schema files, one per schema (pet.schema.json ...).
// Used by "npm run schemas" (to store them), by the API cards (to name the stored file of a response),
// and by "npm run changes" (to see which stored files no longer match the Swagger file).
import type { Spec } from "./swagger.ts";

// "ApiResponse" -> "api-response.schema.json"
export const schemaFileName = (name: string) => `${name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}.schema.json`;

export function swaggerSchemas(spec: Spec): Record<string, any> {
  return (spec.format === "Swagger 2.0" ? spec.raw.definitions : spec.raw.components?.schemas) ?? {};
}

// The name of the schema a $ref points to: "#/components/schemas/Pet" -> "Pet". Other links: undefined.
export function refName(ref: unknown): string | undefined {
  if (typeof ref !== "string") return undefined;
  const match = ref.match(/^#\/(?:components\/schemas|definitions)\/(.+)$/);
  return match?.[1];
}

// One schema, with every $ref copied in, so the file stands on its own.
// A schema that contains itself (a tree, say) keeps a $ref to its own file instead of going on forever.
export function exportSchema(spec: Spec, name: string): Record<string, any> {
  const schemas = swaggerSchemas(spec);
  function inline(node: any, seen: string[]): any {
    if (Array.isArray(node)) return node.map((item) => inline(item, seen));
    if (!node || typeof node !== "object") return node;
    const target = refName(node.$ref);
    if (target) {
      if (seen.includes(target)) return { $ref: schemaFileName(target) };
      return inline(schemas[target], [...seen, target]);
    }
    return Object.fromEntries(Object.entries(node)
      .filter(([key]) => key !== "xml")                       // Swagger's XML hints mean nothing to a JSON check
      .map(([key, value]) => [key, inline(value, seen)]));
  }
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $id: schemaFileName(name),
    title: name,
    $comment: `Exported from the Swagger file (${spec.title} ${spec.version}) by npm run schemas. Edit it to match your own contract.`,
    ...inline(schemas[name], [name]),
  };
}

// Two schema files mean the same contract when they match without their comment (which names the API version).
export function sameContract(a: Record<string, any>, b: Record<string, any>): boolean {
  const strip = ({ $comment, ...rest }: Record<string, any>) => JSON.stringify(rest);
  return strip(a) === strip(b);
}
