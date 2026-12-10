// One place that picks the AI provider from your .env settings.
// Everything in agents/ calls only ask(), embed() and toolChat(), so it works the same with every provider.
import { config } from "./config.ts";
import * as gemini from "./providers/gemini.ts";
import * as openai from "./providers/openai.ts";
import * as claude from "./providers/claude.ts";
import * as claudeCode from "./providers/claude-code.ts";

export { config, hasAi } from "./config.ts";

// A tool the AI may ask to use. It only sees the name, the description and the parameters.
// The code that runs the tool decides what really happens.
export type Tool = { name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id: string; name: string; args: Record<string, any> };
export type ToolResult = { id: string; name: string; result: string };
export type ToolTurn = { text: string; calls: ToolCall[] };      // what the AI said, and the tools it asked for
export interface ToolChat {
  send(message: { text?: string; results?: ToolResult[] }): Promise<ToolTurn>;
}

function noAi(): never {
  throw new Error('AI_PROVIDER is "none", so there is no AI to answer. Set AI_PROVIDER in your .env file.');
}

export async function ask(prompt: string): Promise<string> {
  const ai = config.chat;
  if (ai.provider === "gemini") return gemini.ask(ai, prompt);
  if (ai.provider === "openai" || ai.provider === "ollama") return openai.ask(ai, prompt);
  if (ai.provider === "claude") return claude.ask(ai, prompt);
  if (ai.provider === "claude-code") return claudeCode.ask(ai, prompt);
  noAi();
}

// A conversation in which the AI can ask for tools. Each provider has its own format; this hides the difference.
export function toolChat(system: string, tools: Tool[]): ToolChat {
  const ai = config.chat;
  if (ai.provider === "gemini") return gemini.toolChat(ai, system, tools);
  if (ai.provider === "openai" || ai.provider === "ollama") return openai.toolChat(ai, system, tools);
  if (ai.provider === "claude") return claude.toolChat(ai, system, tools);
  if (ai.provider === "claude-code") return claudeCode.toolChat(ai, system, tools);
  noAi();
}

export async function embed(texts: string[], kind: "document" | "query"): Promise<number[][]> {
  const ai = config.embed;
  if (ai.provider === "gemini") return gemini.embed(ai, texts, kind);
  if (ai.provider === "openai" || ai.provider === "ollama") return openai.embed(ai, texts, kind);
  throw new Error(`No embedding model for "${ai.provider}". Set EMBED_PROVIDER to gemini, openai or ollama, or to none.`);
}

// A short label saved with the index, so we notice when someone switches the embedding model.
export function embedLabel(): string {
  const { provider, model } = config.embed;
  if (provider === "none") return "none (keyword search)";
  const fallback = provider === "gemini" ? "gemini-embedding-001" : provider === "ollama" ? "nomic-embed-text" : "text-embedding-3-small";
  return `${provider}/${model || fallback}`;
}
