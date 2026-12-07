// API chaining: take values from one response and use them in the next requests, for end-to-end scenarios.
//
//  1. SAVE a value from a response:
//       And I save the response field "id" as "petId"
//       And I save the response as "pet"                                   (the whole body)
//       And I save the response header "X-Expires-After" as "expires"
//       And I save the part of the response matching "session: (\d+)" as "session"     (text bodies, tokens)
//  2. USE it anywhere a later step takes text: the path, a header, a query parameter, a body, a data cell:
//       When I send a GET request to "/pet/{petId}"
//       Given the request header "Authorization" is "Bearer {session}"
//  3. CHANGE a body at run time, after "the request body is ..." (a file, a docstring, a data row, or a saved response):
//       Given the request body is the saved "pet"
//       And the request body field "status" is "sold"
//       And the request body field "category" is removed
//
// Values in body fields are typed: 5 -> number, true/false/null, [..] and {..} -> JSON, "{petId}" keeps its type,
// anything else is text. To send the text "5", write it with quotes: "\"5\"".
import { Given } from "../../src/fixtures/index.ts";
import { valueAt, setValueAt, removeValueAt } from "../../src/utils/json-path.ts";
import { typedValue } from "../../src/utils/interpolate.ts";
import type { ScenarioContext } from "../../src/fixtures/context.ts";
import type { DataTable } from "playwright-bdd";

// Two-column tables, with or without a header row: | field | value | (or | name | value |) on top is optional.
function pairs(table: DataTable): [string, string][] {
  const rows = table.raw();
  if (rows.some((r) => r.length !== 2)) throw new Error("This table needs two columns: | field | value |.");
  const header = rows[0]?.map((c) => c.trim().toLowerCase());
  const hasHeader = header && ["field", "name"].includes(header[0]) && header[1] === "value";
  return (hasHeader ? rows.slice(1) : rows) as [string, string][];
}

// ---------------------------------------------------------------- 1. Save values from the last response
Given("I save the response field {string} as {string}", async ({ ctx }, path: string, name: string) => {
  const value = valueAt(ctx.response.body, path);
  if (value === undefined) throw new Error(`The response has no field "${path}" to save. Body: ${ctx.response.text.slice(0, 300)}`);
  ctx.set(name, value);
});

Given("I save the response as {string}", async ({ ctx }, name: string) => {
  if (ctx.response.body === undefined) throw new Error(`The response has no JSON body to save. It was: ${ctx.response.text.slice(0, 300)}`);
  ctx.set(name, structuredClone(ctx.response.body));
});

Given("I save the response header {string} as {string}", async ({ ctx }, header: string, name: string) => {
  const value = ctx.response.headers[header.toLowerCase()];
  if (value === undefined) throw new Error(`The response has no "${header}" header. It has: ${Object.keys(ctx.response.headers).join(", ")}`);
  ctx.set(name, value);
});

// For tokens inside plain text, e.g. "Logged in user session: 6767432565039487615".
// The first ( ) group is saved; with no group, the whole match.
Given("I save the part of the response matching {string} as {string}", async ({ ctx }, pattern: string, name: string) => {
  const match = ctx.response.text.match(new RegExp(pattern));
  if (!match) throw new Error(`Nothing in the response matches /${pattern}/. It was: ${ctx.response.text.slice(0, 300)}`);
  ctx.set(name, match[1] ?? match[0]);
});

// A value made in the scenario itself:  Given I save "{randomInt:11:999}" as "orderId"
Given("I save {string} as {string}", async ({ ctx }, value: string, name: string) => {
  ctx.set(name, typedValue(value, ctx.all()));
});

// ---------------------------------------------------------------- 2. Build the next request from saved values
// A copy of a saved response (or any saved object) becomes the body, ready to change.
Given("the request body is the saved {string}", async ({ ctx }, name: string) => {
  ctx.pending.json = structuredClone(ctx.get(name));
});

function body(ctx: ScenarioContext): Record<string, any> {
  if (ctx.pending.json === undefined) ctx.pending.json = {};             // no body yet: start an empty one
  if (typeof ctx.pending.json !== "object" || ctx.pending.json === null) throw new Error("The request body isn't a JSON object, so it has no fields to change.");
  return ctx.pending.json as Record<string, any>;
}

Given("the request body field {string} is {string}", async ({ ctx }, path: string, value: string) => {
  setValueAt(body(ctx), path, typedValue(value, ctx.all()));
});

Given("the request body field {string} is removed", async ({ ctx }, path: string) => {
  removeValueAt(body(ctx), path);
});

// Many changes at once:
//   And the request body fields are:
//     | field        | value           |
//     | status       | sold            |
//     | tags[0].name | sold-on-{today} |
Given("the request body fields are:", async ({ ctx }, table: DataTable) => {
  for (const [field, value] of pairs(table)) setValueAt(body(ctx), field, typedValue(value, ctx.all()));
});

//   And the request headers are:            And the query parameters are:
//     | name          | value            |     | name     | value |
//     | Authorization | Bearer {session} |     | username | user1 |
Given("the request headers are:", async ({ ctx }, table: DataTable) => {
  for (const [name, value] of pairs(table)) ctx.pending.headers[name] = ctx.fill(value);
});

Given("the query parameters are:", async ({ ctx }, table: DataTable) => {
  const query = (ctx.pending.query ??= {}) as Record<string, string>;
  for (const [name, value] of pairs(table)) query[name] = ctx.fill(value);
});
