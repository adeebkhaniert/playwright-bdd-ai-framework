// "Then the response matches the "Pet" schema": check a response body against a schema from the Swagger file.
// The Swagger file is downloaded once per test worker, then every check reuses it.
import { Ajv } from "ajv";
import { settings } from "../../framework.config.ts";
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
  if (validate(body)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || "(the body)"} ${e.message}`);
}
