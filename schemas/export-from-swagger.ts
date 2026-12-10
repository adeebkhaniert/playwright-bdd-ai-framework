// npm run schemas — copy every schema of your Swagger file into this folder, one file each (pet.schema.json ...).
// $refs are copied in, so each file stands on its own. Files that are already here are NOT overwritten:
// once a schema is stored, it's yours (your contract). Use --force to overwrite them all.
// When the API changes, "npm run changes" tells you which stored files no longer match the Swagger file.
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, settings } from "../framework.config.ts";
import { loadSpec } from "../src/utils/swagger.ts";
import { exportSchema, schemaFileName, swaggerSchemas } from "../src/utils/schema-export.ts";

const force = process.argv.includes("--force");
const spec = await loadSpec(settings.spec, settings.specHeader);
const names = Object.keys(swaggerSchemas(spec));

if (names.length === 0) { console.log("This Swagger file has no schemas to export."); process.exit(0); }
console.log(`From "${spec.title}" ${spec.version}:`);
for (const name of names) {
  const file = join(ROOT, "schemas", schemaFileName(name));
  if (existsSync(file) && !force) { console.log(`  kept     schemas/${schemaFileName(name)} (already here)`); continue; }
  writeFileSync(file, JSON.stringify(exportSchema(spec, name), null, 2) + "\n");
  console.log(`  wrote    schemas/${schemaFileName(name)}`);
}
