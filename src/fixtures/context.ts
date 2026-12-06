// What one scenario remembers between its steps: the last response, values saved for later ({petId}),
// the pets/orders/users it made, and the request it is building. Every scenario starts with an empty one.
import type { ApiResponse, RequestOptions } from "../api/base-client.ts";
import { interpolate, interpolateValue } from "../utils/interpolate.ts";

export class ScenarioContext {
  private values: Record<string, unknown> = {};
  private lastResponse?: ApiResponse;
  pending: RequestOptions & { headers: Record<string, string> } = { headers: {} };   // filled by "Given the request header ..." steps

  // ---- saved values: "And I save the response field "id" as "petId"", then "/pet/{petId}"
  set(name: string, value: unknown): void {
    this.values[name] = value;
  }

  get<T = unknown>(name: string): T {
    if (!(name in this.values)) {
      throw new Error(`Nothing saved as "${name}" in this scenario yet. A step before this one should create or save it.`);
    }
    return this.values[name] as T;
  }

  fill(text: string): string {
    return interpolate(text, this.values);
  }

  // The same for every text inside a data row: { "username": "{random}", "id": "{randomId}" } -> { "username": "qa_...", "id": 1234567890 }
  fillDeep<T>(value: T): T {
    if (typeof value === "string") return interpolateValue(value, this.values) as T;
    if (Array.isArray(value)) return value.map((v) => this.fillDeep(v)) as T;
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.fillDeep(v)])) as T;
    }
    return value;
  }

  all(): Record<string, unknown> {
    return { ...this.values };
  }

  // ---- the last response, for the "Then the response ..." steps
  set response(response: ApiResponse) {
    this.lastResponse = response;
  }

  get response(): ApiResponse {
    if (!this.lastResponse) throw new Error("No request was sent yet in this scenario, so there is no response to check.");
    return this.lastResponse;
  }

  // The request options collected so far; sending a request uses them once and starts over.
  takePending(): RequestOptions {
    const options = this.pending;
    this.pending = { headers: {} };
    return options;
  }
}
