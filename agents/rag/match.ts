// Which endpoint of the Swagger file does a step's request go to?
//   When I send a GET request to "carts/{cartId}"   ->   GET /carts/{cartId}
// {cartId} in a step is a saved value, so it matches a {parameter} of the path. A query (?q=...) is ignored.
// If the base URL already ends with part of the path (".../api/v1/"), that part is left out of the step's path.
import { settings } from "../../framework.config.ts";
import type { Operation } from "./operations.ts";

const basePath = () => new URL(settings.baseURL).pathname.split("/").filter(Boolean);

function segments(path: string): string[] {
  return path.split("?")[0].split("/").filter(Boolean);
}

export function findOperation(ops: Operation[], method: string, stepPath: string): Operation | undefined {
  const wanted = segments(stepPath);
  const base = basePath();
  let best: { op: Operation; score: number } | undefined;
  for (const op of ops) {
    if (op.method !== method.toUpperCase()) continue;
    let card = segments(op.path);
    if (base.length && base.every((b, i) => card[i] === b)) card = card.slice(base.length);
    if (card.length !== wanted.length) continue;
    let score = 0, ok = true;
    for (let i = 0; i < card.length && ok; i++) {
      const param = /^\{.+\}$/.test(card[i]);
      if (param) score += 1;                                   // a {parameter} matches any value
      else if (card[i] === wanted[i]) score += 2;              // the same word matches best
      else ok = false;
    }
    if (ok && (!best || score > best.score)) best = { op, score };
  }
  return best?.op;
}

// Every request in a feature file: { line, method, path } for "When I send a GET request to "...""
export const REQUEST_STEP = /^\s*(?:Given|When|Then|And|But)\s+I send an? (\w+) request to "([^"]*)"/;

// The values a step's path gives the card's {parameters}: carts/abc/product/{productId} on /carts/{cartId}/product/{productId}
// -> [{ name: "cartId", value: "abc" }, { name: "productId", value: "{productId}" }]
export function pathParams(op: Operation, stepPath: string): { name: string; value: string }[] {
  const wanted = segments(stepPath);
  let card = segments(op.path);
  const base = basePath();
  if (base.length && base.every((b, i) => card[i] === b)) card = card.slice(base.length);
  return card.flatMap((c, i) => (/^\{.+\}$/.test(c) && wanted[i] !== undefined ? [{ name: c.slice(1, -1), value: wanted[i] }] : []));
}
