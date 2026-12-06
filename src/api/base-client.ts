// Every request in the framework goes through here: the common steps and every module client.
// It adds the base URL and headers (from playwright.config.ts), measures the time, reads the body,
// and attaches the request and the response to the test report.
import type { APIRequestContext, TestInfo } from "@playwright/test";
import { attachExchange } from "../utils/logger.ts";

export type Query = Record<string, string | number | boolean> | URLSearchParams;

export type RequestOptions = {
  query?: Query;
  headers?: Record<string, string>;
  json?: unknown;                         // a JSON body
  binary?: Buffer;                        // a file body (sent as application/octet-stream unless headers say otherwise)
  form?: Record<string, string>;          // an HTML form body (application/x-www-form-urlencoded)
};

export type ApiResponse = {
  method: string;
  url: string;
  status: number;
  ms: number;
  headers: Record<string, string>;
  text: string;
  body: any;                              // the parsed JSON, or the text when it isn't JSON
};

export class ApiClient {
  constructor(private request: APIRequestContext, private testInfo?: TestInfo) {}

  async send(method: string, path: string, options: RequestOptions = {}): Promise<ApiResponse> {
    method = method.toUpperCase();
    // "/pet/1" would replace the base URL's own path (/api/v3/), so steps can write "/pet/1" or "pet/1": both work.
    const url = /^https?:\/\//i.test(path) ? path : path.replace(/^\/+/, "");
    const headers = { ...options.headers };
    if (options.binary && !Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/octet-stream";
    }

    const started = Date.now();
    const response = await this.request.fetch(url, {
      method,
      params: options.query,
      headers,
      data: options.json ?? options.binary,
      form: options.form,
    });
    const ms = Date.now() - started;

    const text = await response.text();
    let body: any = text;
    try { body = text ? JSON.parse(text) : undefined; } catch { /* not JSON: keep the text */ }

    await attachExchange(this.testInfo, {
      method, url: response.url(), requestHeaders: headers,
      requestBody: options.json ?? options.binary ?? options.form, status: response.status(), ms, responseText: text,
    });
    return { method, url: response.url(), status: response.status(), ms, headers: response.headers(), text, body };
  }

  get(path: string, options?: RequestOptions) { return this.send("GET", path, options); }
  post(path: string, options?: RequestOptions) { return this.send("POST", path, options); }
  put(path: string, options?: RequestOptions) { return this.send("PUT", path, options); }
  delete(path: string, options?: RequestOptions) { return this.send("DELETE", path, options); }
}
