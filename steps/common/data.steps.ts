// Plug-and-play data steps: load test data from Excel, CSV or JSON, and save values to use later.
//   Given the data row "USR-01" from "users.xlsx" sheet "create"
//   Given the data row "ORD-01" from "orders.csv"
//   And I save the response field "id" as "petId"      ...then use "{petId}" in any later step
import { Given } from "../../src/fixtures/index.ts";
import { getRow } from "../../src/data/read-data.ts";
import { valueAt } from "../../src/utils/json-path.ts";

Given("the data row {string} from {string} sheet {string}", async ({ ctx }, id: string, file: string, sheet: string) => {
  ctx.set("row", ctx.fillDeep(await getRow(file, sheet, id)));
});

Given("the data row {string} from {string}", async ({ ctx }, id: string, file: string) => {
  ctx.set("row", ctx.fillDeep(await getRow(file, undefined, id)));
});

Given("I save the response field {string} as {string}", async ({ ctx }, path: string, name: string) => {
  const value = valueAt(ctx.response.body, path);
  if (value === undefined) throw new Error(`The response has no field "${path}" to save. Body: ${ctx.response.text.slice(0, 300)}`);
  ctx.set(name, value);
});

Given("I save {string} as {string}", async ({ ctx }, value: string, name: string) => {
  ctx.set(name, ctx.fill(value));
});
