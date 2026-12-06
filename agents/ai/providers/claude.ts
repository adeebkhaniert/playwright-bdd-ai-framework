// Anthropic's Claude, through Anthropic's official SDK (npm package @anthropic-ai/sdk).
// Sign in once with `ant auth login`, or put an API key in AI_API_KEY (or ANTHROPIC_API_KEY).
// Claude has no embedding model, so set EMBED_PROVIDER to another provider, or to "none" for keyword search.
import type { AiSettings } from "../config.ts";
import type { Tool, ToolCall, ToolTurn, ToolChat } from "../index.ts";

// Models that can hand a declined request to another model automatically (Anthropic's "fallbacks").
const FALLBACK_MODELS = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"];

let client: any;

export async function ask(ai: AiSettings, prompt: string): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");   // loaded only when Claude is used
  client ??= ai.key ? new Anthropic({ apiKey: ai.key }) : new Anthropic();
  const model = ai.model || "claude-opus-5-5";
  const useFallbacks = FALLBACK_MODELS.includes(model);

  const request: any = { model, max_tokens: 16000, messages: [{ role: "user", content: prompt }] };
  const response = useFallbacks
    ? await client.beta.messages.create({ ...request, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(request);

  if (response.stop_reason === "refusal") {
    throw new Error(`Claude declined to answer (${response.stop_details?.category ?? "no category given"}).`);
  }
  return response.content.filter((block: any) => block.type === "text").map((block: any) => block.text).join("");
}

// Tool use, the Claude way: the AI answers with "tool_use" blocks, and each answer goes back as a "tool_result" block.
export function toolChat(ai: AiSettings, system: string, tools: Tool[]): ToolChat {
  const model = ai.model || "claude-opus-5-5";
  const messages: any[] = [];
  const claudeTools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  return {
    async send({ text, results }) {
      const { default: Anthropic } = await import("@anthropic-ai/sdk");
      client ??= ai.key ? new Anthropic({ apiKey: ai.key }) : new Anthropic();
      const content: any[] = (results ?? []).map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.result }));
      if (text) content.push({ type: "text", text });
      messages.push({ role: "user", content });

      const request: any = { model, max_tokens: 16000, system, tools: claudeTools, messages, thinking: { type: "adaptive" } };
      const response = FALLBACK_MODELS.includes(model)
        ? await client.beta.messages.create({ ...request, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : await client.messages.create(request);
      if (response.stop_reason === "refusal") {
        throw new Error(`Claude declined to answer (${response.stop_details?.category ?? "no category given"}).`);
      }
      messages.push({ role: "assistant", content: response.content });       // unchanged, thinking blocks included
      const calls: ToolCall[] = response.stop_reason === "max_tokens" ? [] :   // a cut-off tool call is not safe to run
        response.content.filter((b: any) => b.type === "tool_use").map((b: any) => ({ id: b.id, name: b.name, args: b.input ?? {} }));
      const said = response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
      return { text: response.stop_reason === "max_tokens" ? `${said}\n(The reply was cut off.)` : said, calls } satisfies ToolTurn;
    },
  };
}
