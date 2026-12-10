// Claude through Claude Code (the `claude` command), signed in with your Claude subscription: no API key.
// Each turn runs `claude -p` once, with the whole conversation so far, and Claude answers in a fixed JSON shape
// (what it says, and the tools it wants). Claude Code's own tools are switched off: only our tools exist.
// It uses your plan's usage limits, and it's slower than an API (a few seconds to start each turn).
// Install Claude Code and sign in once (run `claude`), then set AI_PROVIDER=claude-code. AI_MODEL: sonnet (default) or opus.
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AiSettings } from "../config.ts";
import type { Tool, ToolCall, ToolTurn, ToolChat } from "../index.ts";

// An empty folder to run in, so no project or personal Claude settings (CLAUDE.md, hooks) reach the test agent.
const quietFolder = mkdtempSync(join(tmpdir(), "claude-code-provider-"));

function runClaude(ai: AiSettings, system: string, input: string, schema?: object): Promise<any> {
  const args = ["-p", "--output-format", "json", "--no-session-persistence", "--setting-sources", "", "--tools", "",
    "--model", ai.model || "sonnet", "--system-prompt", system];
  if (schema) args.push("--json-schema", JSON.stringify(schema));
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;                      // use the subscription sign-in, never a stray API key
  return new Promise((resolve, reject) => {
    const child = execFile("claude", args, { cwd: quietFolder, env, maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 }, (error, stdout, stderr) => {
      let data: any;
      try { data = JSON.parse(stdout); } catch {
        const why = (error as any)?.code === "ENOENT" ? "the claude command isn't installed (see claude.com/claude-code)" : (stderr || stdout || String(error)).trim().slice(0, 500);
        return reject(new Error(`Claude Code: ${why}`));
      }
      if (data.is_error) return reject(new Error(`Claude Code: ${String(data.result ?? data.subtype).slice(0, 500)}`));
      resolve(data);
    });
    child.stdin?.end(input);
  });
}

export async function ask(ai: AiSettings, prompt: string): Promise<string> {
  const data = await runClaude(ai, "Answer the user's request.", prompt);
  return String(data.result ?? "");
}

export function toolChat(ai: AiSettings, system: string, tools: Tool[]): ToolChat {
  const toolList = tools.map((t) => `- ${t.name}: ${t.description}\n  parameters (JSON Schema): ${JSON.stringify(t.parameters)}`).join("\n");
  const fullSystem = `${system}

YOUR TOOLS
You act only through these tools. Every reply is JSON: "say" (a short note, or your report) and "calls" (the tools you
want now, in order). Each call has "tool" (its name) and "args_json" (its arguments as a JSON object in a string,
following its parameters). Ask for several tools in one reply when they don't depend on each other. You get every
tool's result in the next message.
${toolList}`;
  const schema = {
    type: "object", required: ["say", "calls"],
    properties: {
      say: { type: "string" },
      calls: { type: "array", items: { type: "object", required: ["tool", "args_json"],
        properties: { tool: { type: "string", enum: tools.map((t) => t.name) }, args_json: { type: "string" } } } },
    },
  };
  const transcript: string[] = [];
  let n = 0;
  return {
    async send({ text, results }) {
      for (const r of results ?? []) transcript.push(`[result of ${r.name}, call ${r.id}]\n${r.result}`);
      if (text) transcript.push(`[the human]\n${text}`);
      const data = await runClaude(ai, fullSystem, transcript.join("\n\n"), schema);
      const out = data.structured_output ?? (() => { try { return JSON.parse(data.result); } catch { return { say: String(data.result ?? ""), calls: [] }; } })();
      const calls: ToolCall[] = [];
      for (const c of out.calls ?? []) {
        let args: Record<string, any> = {};
        try { args = JSON.parse(c.args_json || "{}"); } catch { args = { _broken_json: c.args_json }; }
        calls.push({ id: `c${++n}`, name: c.tool, args });
      }
      transcript.push(`[you]\n${JSON.stringify({ say: out.say ?? "", calls: calls.map((c) => ({ id: c.id, tool: c.name, args: c.args })) })}`);
      return { text: String(out.say ?? "").trim(), calls } satisfies ToolTurn;
    },
  };
}
