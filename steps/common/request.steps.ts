// Plug-and-play steps: build and send a request to ANY path of your API, with no code.
//   Given the request header "X-Request-Id" is "{random}"
//   And the query parameter "status" is "sold"
//   And the request body is the file "new-pet.json"
//   When I send a POST request to "/pet"
// {placeholders} are filled in from saved values (see src/utils/interpolate.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Given, When } from "../../src/fixtures/index.ts";
import { settings } from "../../framework.config.ts";
import { schemaFileProblems } from "../../src/utils/schema.ts";

Given("the request header {string} is {string}", async ({ ctx }, name: string, value: string) => {
  ctx.pending.headers[name] = ctx.fill(value);
});

Given("the query parameter {string} is {string}", async ({ ctx }, name: string, value: string) => {
  const query = (ctx.pending.query ??= {}) as Record<string, string>;
  query[name] = ctx.fill(value);
});

Given("the request body is:", async ({ ctx }, body: string) => {
  ctx.pending.json = JSON.parse(ctx.fill(body));
});

Given("the request body is the file {string}", async ({ ctx }, file: string) => {
  const text = readFileSync(join(settings.dataDir, "bodies", file), "utf8");
  ctx.pending.json = JSON.parse(ctx.fill(text));
});

// Use the data row loaded by "Given the data row ... from ..." (steps/common/data.steps.ts) as the JSON body.
Given("the request body is the data row", async ({ ctx }) => {
  ctx.pending.json = ctx.get("row");
});

// Check the body we're ABOUT to send against a stored schema: catches test data with the wrong types
// (CSV cells are always text, so "120" would go out as a string) before the API sees it.
Given("the request body matches the schema file {string}", async ({ ctx }, file: string) => {
  const problems = schemaFileProblems(file, ctx.pending.json);
  if (problems.length) throw new Error(`Our request body doesn't match schemas/${file}:\n  ${problems.join("\n  ")}`);
});

When("I send a {word} request to {string}", async ({ api, ctx }, method: string, path: string) => {
  ctx.response = await api.send(method, ctx.fill(path), ctx.takePending());
});

// Delete what the scenario made, after it ends, even if it fails. The module clients do this by themselves;
// with common steps you say it once, right after you create something:
//   And afterwards, clean up with a DELETE request to "/pet/{petId}"
Given("afterwards, clean up with a {word} request to {string}", async ({ api, ctx, cleanup }, method: string, path: string) => {
  const url = ctx.fill(path);
  cleanup.add(`${method} ${url}`, () => api.send(method, url));
});

// The same, for a delete that needs a login (the card says "Auth: ..."): the header is filled in now, while the token exists.
//   And afterwards, clean up with a DELETE request to "/products/{productId}" with the header "Authorization" set to "Bearer {adminToken}"
Given("afterwards, clean up with a {word} request to {string} with the header {string} set to {string}", async ({ api, ctx, cleanup }, method: string, path: string, name: string, value: string) => {
  const url = ctx.fill(path);
  const headers = { [name]: ctx.fill(value) };
  cleanup.add(`${method} ${url}`, () => api.send(method, url, { headers }));
});
