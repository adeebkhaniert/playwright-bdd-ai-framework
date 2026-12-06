// Domain steps for /user. The data-driven scenario takes each user from a row of test-data/users.xlsx.
import { expect } from "@playwright/test";
import { Given, When, Then } from "../src/fixtures/index.ts";
import type { ScenarioContext } from "../src/fixtures/context.ts";
import type { User } from "../src/api/user-client.ts";
import { getRow } from "../src/data/read-data.ts";

function user(ctx: ScenarioContext): User {
  return ctx.get<User>("user");
}

// ---------------------------------------------------------------- Given
// The row IS the user: only the columns that have a value are sent, so an empty cell tests a missing field.
Given("the user {string} from {string} sheet {string}", async ({ ctx }, id: string, file: string, sheet: string) => {
  ctx.set("user", ctx.fillDeep(await getRow(file, sheet, id)) as User);
});

// ---------------------------------------------------------------- When
When("I create the user", async ({ users, ctx }) => {
  ctx.response = await users.create(user(ctx));
});

When("I read the user {string}", async ({ users, ctx }, username: string) => {
  ctx.response = await users.get(ctx.fill(username));
});

When("I log in as {string} with password {string}", async ({ users, ctx }, username: string, password: string) => {
  ctx.response = await users.login(ctx.fill(username), ctx.fill(password));
});

// ---------------------------------------------------------------- Then
// The server hides passwords when you read a user back ("XXXXXXXXXXX"), so the password isn't compared.
Then("reading the user back gives the same data", async ({ users, ctx }) => {
  const { password, ...sent } = user(ctx);
  const { status, body } = await users.get(sent.username!);
  expect(status).toBe(200);
  expect(body).toMatchObject(sent);
});
