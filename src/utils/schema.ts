// Schema checks, two ways:
//   the response matches the "Pet" schema               -> the schema in the Swagger file (always the latest docs)
//   the response matches the schema file "pet.schema.json"  -> a schema stored in schemas/ (your contract, kept in git)
// The Swagger file is downloaded once per test worker, and the schema files are read once, then every check reuses them.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv, type ErrorObject } from "ajv";
import { ROOT, settings } from "../../framework.config.ts";
import { loadSpec, type Spec } from "./swagger.ts";

let spec: Promise<Spec> | undefined;
let ajv: Ajv | undefined;

async function validator(): Promise<{ ajv: Ajv; spec: Spec }> {
  spec ??= loadSpec(settings.spec, settings.specHeader);
  const loaded = await spec;
  if (!ajv) {
    // strict: false and validateFormats: false, because Swagger files use their own words (example, xml, int64...)
    ajv = new Ajv({ strict: false, validateFormats: false, allErrors: true });
    ajv.addSchema(loaded.raw, "swagger");
  }
  return { ajv, spec: loaded };
}

// Returns the problems found, or an empty list when the body matches.
export async function schemaProblems(name: string, body: unknown): Promise<string[]> {
  const { ajv, spec } = await validator();
  const where = spec.format === "Swagger 2.0" ? "definitions" : "components/schemas";
  const schemas = spec.format === "Swagger 2.0" ? spec.raw.definitions : spec.raw.components?.schemas;
  if (!schemas?.[name]) {
    throw new Error(`No schema called "${name}" in the Swagger file. It has: ${Object.keys(schemas ?? {}).join(", ")}`);
  }
  const validate = ajv.getSchema(`swagger#/${where}/${name}`)!;
  return validate(body) ? [] : explain(validate.errors);
}

// ---------------------------------------------------------------- stored schema files (schemas/)
const SCHEMA_DIR = join(ROOT, "schemas");
let fileAjv: Ajv | undefined;

// Every *.schema.json file is added under its file name, so one file can use another: { "$ref": "tag.schema.json" }
function fileValidator(): Ajv {
  if (fileAjv) return fileAjv;
  fileAjv = new Ajv({ strict: false, validateFormats: false, allErrors: true });
  for (const file of existsSync(SCHEMA_DIR) ? readdirSync(SCHEMA_DIR) : []) {
    if (!file.endsWith(".schema.json")) continue;
    const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, file), "utf8"));
    fileAjv.addSchema({ ...schema, $id: file }, file);
  }
  return fileAjv;
}

// Returns the problems found, or an empty list when the body matches.
export function schemaFileProblems(file: string, body: unknown): string[] {
  const validate = fileValidator().getSchema(file);
  if (!validate) {
    const files = existsSync(SCHEMA_DIR) ? readdirSync(SCHEMA_DIR).filter((f) => f.endsWith(".schema.json")) : [];
    throw new Error(`No schema file schemas/${file}. There is: ${files.join(", ") || "nothing yet (run npm run schemas)"}`);
  }
  return validate(body) ? [] : explain(validate.errors);
}

// Ajv's errors, as one short line each: "/tags/0/name must be string"
function explain(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => {
    const where = e.instancePath || "(the body)";
    if (e.keyword === "enum") return `${where} must be one of: ${(e.params as any).allowedValues.join(", ")}`;
    if (e.keyword === "additionalProperties") return `${where} has a field the schema doesn't allow: ${(e.params as any).additionalProperty}`;
    return `${where} ${e.message}`;
  });
}
