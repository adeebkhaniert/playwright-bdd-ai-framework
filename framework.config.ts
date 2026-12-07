// Every setting of the framework, read once from .env and test-data/environments/<ENV>.json.
// Nothing else in the project reads process.env for these: if a setting changes, it changes here.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL(".", import.meta.url));

// .env is optional (CI passes settings as environment variables). Variables that are already set win.
if (existsSync(join(ROOT, ".env"))) process.loadEnvFile(join(ROOT, ".env"));

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? "").trim() || fallback;
}

// "Name: value" -> { Name: "value" }, for API_AUTH_HEADER and SPEC_HEADER
export function headerFrom(line: string): Record<string, string> {
  if (!line.includes(":")) return {};
  const [name, ...value] = line.split(":");
  return { [name.trim()]: value.join(":").trim() };
}

type Environment = { baseURL: string; spec?: string; headers?: Record<string, string> };

const envName = env("ENV", "petstore");
const envFile = join(ROOT, "test-data/environments", `${envName}.json`);
if (!existsSync(envFile)) throw new Error(`ENV=${envName}, but there is no ${envFile}. Add it, or set ENV in .env.`);
const environment: Environment = JSON.parse(readFileSync(envFile, "utf8"));

let baseURL = env("BASE_URL", environment.baseURL);
if (!baseURL.endsWith("/")) baseURL += "/";   // so "pet/1" is added to the base URL, not swapped for its last part

export const settings = {
  env: envName,
  baseURL,
  headers: { ...environment.headers, ...headerFrom(env("API_AUTH_HEADER")) },
  spec: env("SPEC", environment.spec ?? ""),  // the Swagger file: for schema checks and the AI agents
  specHeader: env("SPEC_HEADER"),
  dataDir: join(ROOT, "test-data"),           // Excel, CSV and JSON test data, and request bodies
  ci: !!process.env.CI,                       // GitHub Actions (and most CI tools) set CI=true
};
