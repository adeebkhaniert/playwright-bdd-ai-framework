// Google Gemini (free key at aistudio.google.com).
import type { AiSettings } from "../config.ts";
import type { Tool, ToolCall, ToolTurn, ToolChat } from "../index.ts";
import { withRetries } from "./retry.ts";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

function key(ai: AiSettings): string {
  if (!ai.key) throw new Error("Missing AI_API_KEY (or GEMINI_API_KEY) in your .env file.");
  return ai.key;
}

export async function ask(ai: AiSettings, prompt: string): Promise<string> {
  const model = ai.model || "gemini-3.1-flash-lite";
  const data = await withRetries("Gemini", () =>
    fetch(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key(ai), "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0 } }),
    }),
  );
  return (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
}

export async function embed(ai: AiSettings, texts: string[], kind: "document" | "query"): Promise<number[][]> {
  const model = ai.model || "gemini-embedding-001";
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {                 // Gemini takes up to 100 texts per request
    const data = await withRetries("Gemini", () =>
      fetch(`${API}/${model}:batchEmbedContents`, {
        method: "POST",
        headers: { "x-goog-api-key": key(ai), "Content-Type": "application/json" },
        body: JSON.stringify({
          requests: texts.slice(i, i + 100).map((text) => ({
            model: `models/${model}`,
            content: { parts: [{ text }] },
            taskType: kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
            outputDimensionality: 768,
          })),
        }),
      }),
    );
    out.push(...data.embeddings.map((e: { values: number[] }) => e.values));
  }
  return out;
}

// Tool use: Gemini needs its own reply back unchanged in the next request, so we keep the whole conversation here.
export function toolChat(ai: AiSettings, system: string, tools: Tool[]): ToolChat {
  const model = ai.model || "gemini-3.1-flash-lite";
  const contents: any[] = [];
  return {
    async send({ text, results }) {
      if (results?.length) {
        contents.push({ role: "user", parts: results.map((r) => ({ functionResponse: { name: r.name, response: { result: r.result } } })) });
      }
      if (text) contents.push({ role: "user", parts: [{ text }] });
      const data = await withRetries("Gemini", () =>
        fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "x-goog-api-key": key(ai), "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, tools: [{ functionDeclarations: tools }] }),
        }),
      );
      const reply = data.candidates?.[0]?.content ?? { role: "model", parts: [] };
      contents.push(reply);
      const parts: any[] = reply.parts ?? [];
      const calls: ToolCall[] = parts.filter((p) => p.functionCall)
        .map((p, i) => ({ id: p.functionCall.id ?? `call-${contents.length}-${i}`, name: p.functionCall.name, args: p.functionCall.args ?? {} }));
      return { text: parts.map((p) => p.text ?? "").join("").trim(), calls } satisfies ToolTurn;
    },
  };
}
