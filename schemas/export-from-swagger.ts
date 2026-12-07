// npm run schemas — copy every schema of your Swagger file into this folder, one file each (pet.schema.json ...).
// $refs are copied in, so each file stands on its own. Files that are already here are NOT overwritten:
// once a schema is stored, it's yours (your contract). Use --force to overwrite them all.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, settings } from "../framework.config.ts";
import { loadSpec } from "../src/utils/swagger.ts";

const force = process.argv.includes("--force");
const spec = await loadSpec(settings.spec, settings.specHeader);
const swagger2 = spec.format === "Swagger 2.0";
const schemas: Record<string, any> = (swagger2 ? spec.raw.definitions : spec.raw.components?.schemas) ?? {};
const refPrefix = swagger2 ? "#/definitions/" : "#/components/schemas/";

// "ApiResponse" -> "api-response.schema.json"
const fileName = (name: string) => `${name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}.schema.json`;

// Replace {"$ref": "#/components/schemas/Category"} with the Category schema itself.
// A schema that contains itself (a tree, say) keeps a $ref to its own file instead of going on forever.
function inline(node: any, seen: string[]): any {
  if (Array.isArray(node)) return node.map((item) => inline(item, seen));
  if (!node || typeof node !== "object") return node;
  if (typeof node.$ref === "string" && node.$ref.startsWith(refPrefix)) {
    const name = node.$ref.slice(refPrefix.length);
    if (seen.includes(name)) return { $ref: fileName(name) };
    return inline(schemas[name], [...seen, name]);
  }
  return Object.fromEntries(Object.entries(node)
    .filter(([key]) => key !== "xml")                       // Swagger's XML hints mean nothing to a JSON check
    .map(([key, value]) => [key, inline(value, seen)]));
}

if (Object.keys(schemas).length === 0) { console.log("This Swagger file has no schemas to export."); process.exit(0); }
console.log(`From "${spec.title}" ${spec.version}:`);
for (const [name, schema] of Object.entries(schemas)) {
  const file = join(ROOT, "schemas", fileName(name));
  if (existsSync(file) && !force) { console.log(`  kept     schemas/${fileName(name)} (already here)`); continue; }
  const stored = {
    $schema: "http://json-schema.org/draft-07/schema#",
    $id: fileName(name),
    title: name,
    $comment: `Exported from the Swagger file (${spec.title} ${spec.version}) by npm run schemas. Edit it to match your own contract.`,
    ...inline(schema, [name]),
  };
  writeFileSync(file, JSON.stringify(stored, null, 2) + "\n");
  console.log(`  wrote    schemas/${fileName(name)}`);
}
