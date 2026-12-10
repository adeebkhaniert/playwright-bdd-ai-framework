// Plug-and-play checks on the last response, for ANY API:
//   Then the response status is 200
//   And the response field "name" is "Rex"
//   And the response matches the "Pet" schema                 (the schema in the Swagger file)
//   And the response matches the schema file "pet.schema.json"  (a schema stored in schemas/)
//   And every item in the response field "data" matches the schema file "product.schema.json"   (a list inside a field)
// Field paths: "name", "category.name", "tags[0].name", "[0].id" (see src/utils/json-path.ts).
import { expect } from "@playwright/test";
import { Then } from "../../src/fixtures/index.ts";
import { valueAt, asText } from "../../src/utils/json-path.ts";
import { schemaProblems, schemaFileProblems } from "../../src/utils/schema.ts";

Then("the response status is {int}", async ({ ctx }, status: number) => {
  const { method, url, status: actual, text } = ctx.response;
  expect(actual, `${method} ${url} gave ${actual}: ${text.slice(0, 300)}`).toBe(status);
});

// When the card lists more than one code for the same mistake, e.g. "400 Invalid input" and "422 Validation exception"
Then("the response status is one of {string}", async ({ ctx }, list: string) => {
  const allowed = list.split(/[,\s]+/).filter(Boolean).map(Number);
  const { status, text } = ctx.response;
  expect(allowed.includes(status), `expected one of ${allowed.join(", ")}, but got ${status}: ${text.slice(0, 300)}`).toBe(true);
});

Then("the response field {string} is {string}", async ({ ctx }, path: string, expected: string) => {
  expect(asText(valueAt(ctx.response.body, path)), `field "${path}"`).toBe(ctx.fill(expected));
});

Then("the response field {string} contains {string}", async ({ ctx }, path: string, expected: string) => {
  expect(asText(valueAt(ctx.response.body, path)), `field "${path}"`).toContain(ctx.fill(expected));
});

Then("the response field {string} exists", async ({ ctx }, path: string) => {
  expect(valueAt(ctx.response.body, path), `field "${path}"`).toBeDefined();
});

Then("the response field {string} does not exist", async ({ ctx }, path: string) => {
  expect(valueAt(ctx.response.body, path), `field "${path}"`).toBeUndefined();
});

Then("the response is a list with at least {int} item(s)", async ({ ctx }, count: number) => {
  const body = ctx.response.body;
  expect(Array.isArray(body), "the response is a list").toBe(true);
  expect(body.length).toBeGreaterThanOrEqual(count);
});

// e.g. And the response list has an item with "id" = "{petId}"
Then("the response list has an item with {string} = {string}", async ({ ctx }, path: string, expected: string) => {
  const body = ctx.response.body;
  expect(Array.isArray(body), "the response is a list").toBe(true);
  const want = ctx.fill(expected);
  const found = body.some((item: unknown) => asText(valueAt(item, path)) === want);
  expect(found, `no item with ${path} = ${want} among ${body.length} items`).toBe(true);
});

Then("the response matches the {string} schema", async ({ ctx }, name: string) => {
  const problems = await schemaProblems(name, ctx.response.body);
  expect(problems, `the response doesn't match the "${name}" schema in the Swagger file`).toEqual([]);
});

// A schema stored in schemas/ (see schemas/README.md). Lists: one schema for the item, checked on every item.
Then("the response matches the schema file {string}", async ({ ctx }, file: string) => {
  const problems = schemaFileProblems(file, ctx.response.body);
  expect(problems, `the response doesn't match schemas/${file}`).toEqual([]);
});

Then("every item in the response list matches the schema file {string}", async ({ ctx }, file: string) => {
  const body = ctx.response.body;
  expect(Array.isArray(body), "the response is a list").toBe(true);
  const problems = body.flatMap((item: unknown, i: number) => schemaFileProblems(file, item).map((p) => `item ${i}: ${p}`));
  expect(problems, `items that don't match schemas/${file}`).toEqual([]);
});

// When the list is inside a field, like a page of results: { "data": [ ... ], "total": 6 }
Then("the response field {string} is a list with at least {int} item(s)", async ({ ctx }, path: string, count: number) => {
  const list = valueAt(ctx.response.body, path);
  expect(Array.isArray(list), `field "${path}" is a list`).toBe(true);
  expect((list as unknown[]).length, `items in "${path}"`).toBeGreaterThanOrEqual(count);
});

Then("the response field {string} has an item with {string} = {string}", async ({ ctx }, path: string, field: string, expected: string) => {
  const list = valueAt(ctx.response.body, path);
  expect(Array.isArray(list), `field "${path}" is a list`).toBe(true);
  const want = ctx.fill(expected);
  const found = (list as unknown[]).some((item) => asText(valueAt(item, field)) === want);
  expect(found, `no item in "${path}" with ${field} = ${want}`).toBe(true);
});

Then("every item in the response field {string} matches the schema file {string}", async ({ ctx }, path: string, file: string) => {
  const list = valueAt(ctx.response.body, path);
  expect(Array.isArray(list), `field "${path}" is a list`).toBe(true);
  const problems = (list as unknown[]).flatMap((item, i) => schemaFileProblems(file, item).map((p) => `item ${i}: ${p}`));
  expect(problems, `items in "${path}" that don't match schemas/${file}`).toEqual([]);
});

Then("the response time is under {int} ms", async ({ ctx }, limit: number) => {
  expect(ctx.response.ms, `${ctx.response.method} ${ctx.response.url}`).toBeLessThan(limit);
});
