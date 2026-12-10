// Load any Swagger / OpenAPI file: from a URL or a file on your computer, in JSON or YAML,
// OpenAPI 3.x or the older Swagger 2.0. Used by the schema check and by the AI agents.
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { headerFrom } from "../../framework.config.ts";

export type Spec = { raw: any; title: string; version: string; format: "OpenAPI 3" | "Swagger 2.0" };

export async function loadSpec(source: string, header = ""): Promise<Spec> {
  if (!source) throw new Error("Missing SPEC. In your .env file, set SPEC to the URL or file path of your Swagger file.");

  let text: string;
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { headers: headerFrom(header), signal: AbortSignal.timeout(30_000) }).catch((e) => {
      throw new Error(`Could not reach ${new URL(source).host} to download the Swagger file (${e.cause?.code ?? e.name}). The API may be down or your network may block it: open ${source} in a browser to check, then try again.`);
    });
    if (!res.ok) throw new Error(`Could not download the Swagger file (HTTP ${res.status}). Check SPEC and SPEC_HEADER.`);
    text = await res.text();
  } else {
    text = readFileSync(source, "utf8");
  }

  // JSON is also valid YAML, but JSON.parse is faster and gives clearer errors for JSON files.
  const raw = text.trimStart().startsWith("{") ? JSON.parse(text) : parseYaml(text);
  if (!raw?.paths) throw new Error("This file has no 'paths' section, so it doesn't look like a Swagger / OpenAPI file.");

  const format = raw.swagger?.toString().startsWith("2") ? "Swagger 2.0" : "OpenAPI 3";
  return { raw, title: raw.info?.title ?? "your API", version: raw.info?.version ?? "", format };
}
