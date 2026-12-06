// An MCP server: it lets GitHub Copilot (agent mode in VS Code), Claude Code, Cursor and other AI assistants
// search your API documentation as a tool. The assistant's own AI writes the answer; this only finds the cards,
// so with EMBED_PROVIDER=ollama or none your documentation never leaves your computer.
// It talks over stdin/stdout using JSON-RPC (the MCP standard), so it must never print anything else to stdout.
import * as readline from "node:readline";
import { loadIndex, search } from "../rag/search.ts";

const tools = [
  {
    name: "search_api_docs",
    description: "Search the API's Swagger/OpenAPI documentation by meaning. Returns the most relevant endpoint cards (method, path, parameters, request body fields, responses). Use it before answering questions about this API or writing tests for it.",
    inputSchema: {
      type: "object",
      properties: {
        question: { type: "string", description: "What you want to find, in plain words, e.g. 'cancel an order'" },
        top: { type: "number", description: "How many cards to return (default 3, max 10)" },
      },
      required: ["question"],
    },
  },
  {
    name: "get_endpoint",
    description: "Get the full card for one endpoint, e.g. 'POST /pet'.",
    inputSchema: { type: "object", properties: { endpoint: { type: "string" } }, required: ["endpoint"] },
  },
  {
    name: "list_endpoints",
    description: "List every endpoint in the API with its one-line summary.",
    inputSchema: { type: "object", properties: {} },
  },
];

async function callTool(name: string, args: any): Promise<string> {
  const { api, cards } = loadIndex();
  if (name === "search_api_docs") {
    const hits = await search(String(args.question ?? ""), Math.min(Number(args.top) || 3, 10));
    return hits.map((h) => `${h.text}\n(match score ${h.score.toFixed(3)})`).join("\n\n---\n\n");
  }
  if (name === "get_endpoint") {
    const wanted = String(args.endpoint ?? "").trim().toUpperCase().replace(/\s+/, " ");
    const card = cards.find((c) => c.endpoint.toUpperCase() === wanted);
    return card ? card.text : `No endpoint "${args.endpoint}" in ${api}. Use list_endpoints to see them all.`;
  }
  if (name === "list_endpoints") {
    return `${api}: ${cards.length} endpoints\n` + cards.map((c) => `${c.endpoint} — ${c.text.split("\n")[1].replace("Summary: ", "")}`).join("\n");
  }
  throw new Error(`Unknown tool: ${name}`);
}

function send(message: object) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
}

async function handle(msg: any) {
  if (msg.id === undefined) return;                       // a notification: no reply expected
  try {
    if (msg.method === "initialize") {
      return send({ id: msg.id, result: {
        protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "api-docs", version: "1.0.0" },
        instructions: `Documentation for the ${loadIndex().api} API. Search it before answering questions about the API or writing tests for it, and name the endpoint you used.`,
      } });
    }
    if (msg.method === "ping") return send({ id: msg.id, result: {} });
    if (msg.method === "tools/list") return send({ id: msg.id, result: { tools } });
    if (msg.method === "tools/call") {
      try {
        const text = await callTool(msg.params?.name, msg.params?.arguments ?? {});
        return send({ id: msg.id, result: { content: [{ type: "text", text }] } });
      } catch (error: any) {
        return send({ id: msg.id, result: { content: [{ type: "text", text: error.message }], isError: true } });
      }
    }
    send({ id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
  } catch (error: any) {
    send({ id: msg.id, error: { code: -32603, message: error.message } });
  }
}

const lines = readline.createInterface({ input: process.stdin });
for await (const line of lines) {
  if (!line.trim()) continue;
  let msg: any;
  try { msg = JSON.parse(line); } catch { send({ id: null, error: { code: -32700, message: "Parse error" } }); continue; }
  await handle(msg);
}
