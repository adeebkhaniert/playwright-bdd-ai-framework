// The AI settings, all from .env (see .env.example), so you never change code to switch the AI model.
// Importing framework.config.ts loads .env and gives us the project folder and the Swagger file setting.
import { join } from "node:path";
import { ROOT, settings } from "../../framework.config.ts";

export type Provider = "gemini" | "openai" | "ollama" | "claude" | "claude-code" | "none";
const PROVIDERS = ["gemini", "openai", "ollama", "claude", "claude-code", "none"];

function env(name: string, fallback = ""): string {
  return (process.env[name] ?? "").trim() || fallback;
}

function provider(name: string, value: string): Provider {
  if (!PROVIDERS.includes(value)) {
    throw new Error(`${name}="${value}" is not supported. Use one of: ${PROVIDERS.join(", ")}.`);
  }
  return value as Provider;
}

const chatProvider = provider("AI_PROVIDER", env("AI_PROVIDER", "gemini"));
// Claude has no embedding model of its own, so it needs another provider for search (or "none" = keyword search).
const embedProvider = provider("EMBED_PROVIDER", env("EMBED_PROVIDER", chatProvider.startsWith("claude") ? "" : chatProvider) || "none");
const sameProvider = embedProvider === chatProvider;

export const config = {
  root: ROOT,
  spec: settings.spec,                     // a URL or a file path, JSON or YAML, OpenAPI 3 or Swagger 2.0
  specHeader: settings.specHeader,
  dataDir: join(ROOT, "data"),             // the cards and the search index (git-ignored, made by "npm run setup")
  topK: Number(env("TOP_K", "3")),         // how many cards to give the AI for each question
  chat: {
    provider: chatProvider,
    model: env("AI_MODEL"),
    key: env("AI_API_KEY"),
    baseUrl: env("AI_BASE_URL"),
  },
  embed: {
    provider: embedProvider,
    model: env("EMBED_MODEL"),
    key: env("EMBED_API_KEY") || (sameProvider ? env("AI_API_KEY") : ""),
    baseUrl: env("EMBED_BASE_URL") || (sameProvider ? env("AI_BASE_URL") : ""),
  },
};

export type AiSettings = typeof config.chat;

// True when an AI is set up, so scripts can say "no AI key here" instead of failing.
export function hasAi(): boolean {
  const { provider, key } = config.chat;
  if (provider === "none") return false;
  return provider === "ollama" || provider.startsWith("claude") || !!key;   // ollama needs no key; claude can use "ant auth login", claude-code your Claude sign-in
}
