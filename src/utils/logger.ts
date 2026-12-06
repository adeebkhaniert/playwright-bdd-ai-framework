// Every request and its response go into the test report, so a failed test shows exactly what was sent and
// what came back. Long bodies are cut, and the auth header is never written to the report.
import type { TestInfo } from "@playwright/test";

const MAX = 4000;

function cut(text: string): string {
  return text.length > MAX ? `${text.slice(0, MAX)}\n... (${text.length - MAX} more characters)` : text;
}

function pretty(body: unknown): string {
  if (body === undefined) return "(no body)";
  if (Buffer.isBuffer(body)) return `(binary, ${body.length} bytes)`;
  if (typeof body === "string") return body;
  return JSON.stringify(body, null, 2);
}

function safeHeaders(headers: Record<string, string> = {}): string {
  return Object.entries(headers)
    .map(([name, value]) => `${name}: ${/authorization|api-key|token|cookie/i.test(name) ? "***" : value}`)
    .join("\n");
}

export type Exchange = {
  method: string;
  url: string;
  requestHeaders?: Record<string, string>;
  requestBody?: unknown;
  status: number;
  ms: number;
  responseText: string;
};

export async function attachExchange(testInfo: TestInfo | undefined, x: Exchange): Promise<void> {
  if (!testInfo) return;
  const text = [
    `${x.method} ${x.url}`,
    safeHeaders(x.requestHeaders),
    "",
    cut(pretty(x.requestBody)),
    "",
    `--> ${x.status} in ${x.ms} ms`,
    "",
    cut(x.responseText || "(empty)"),
  ].join("\n");
  await testInfo.attach(`${x.method} ${new URL(x.url).pathname} -> ${x.status}`, { body: text, contentType: "text/plain" });
}
