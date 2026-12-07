// Plug-and-play data steps: load one row of test data from Excel, CSV or JSON. The row is saved as "row".
//   Given the data row "USR-01" from "users.xlsx" sheet "create"
//   Given the data row "ORD-01" from "orders.csv"
// Saving values from responses for later steps is in chaining.steps.ts.
import { Given } from "../../src/fixtures/index.ts";
import { getRow } from "../../src/data/read-data.ts";

Given("the data row {string} from {string} sheet {string}", async ({ ctx }, id: string, file: string, sheet: string) => {
  ctx.set("row", ctx.fillDeep(await getRow(file, sheet, id)));
});

Given("the data row {string} from {string}", async ({ ctx }, id: string, file: string) => {
  ctx.set("row", ctx.fillDeep(await getRow(file, undefined, id)));
});
