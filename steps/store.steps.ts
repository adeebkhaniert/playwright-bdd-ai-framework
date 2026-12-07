// Domain steps for /store: orders and the inventory.
import { expect } from "@playwright/test";
import { Given, When, Then } from "../src/fixtures/index.ts";
import type { ScenarioContext } from "../src/fixtures/context.ts";
import type { Order, StoreClient } from "../src/api/store-client.ts";
import { newOrder, randomOrderId } from "../src/builders/order.builder.ts";
import { getRow } from "../src/data/read-data.ts";

function order(ctx: ScenarioContext): Order {
  return ctx.get<Order>("order");
}

// ---------------------------------------------------------------- Given
Given("a new order", async ({ store, ctx }) => {
  const created = newOrder();
  const response = await store.placeOrder(created);
  expect(response.status, `could not place the order for this scenario: ${response.text.slice(0, 200)}`).toBe(200);
  ctx.set("order", created);
});

// Data-driven: an order whose fields come from a row of test-data (Excel, CSV or JSON).
// CSV has no types (everything is text), so the numbers and true/false are turned back into numbers and true/false here.
Given("the order {string} from {string}", async ({ ctx }, id: string, file: string) => {
  const row = ctx.fillDeep(await getRow(file, undefined, id));
  const fields: Partial<Order> = { ...row };
  if (row.petId !== undefined) fields.petId = Number(row.petId);
  if (row.quantity !== undefined) fields.quantity = Number(row.quantity);
  if (row.complete !== undefined) fields.complete = String(row.complete).toLowerCase() === "true";
  ctx.set("order", newOrder(fields));
});

// ---------------------------------------------------------------- When
When("I place the order", async ({ store, ctx }) => {
  ctx.response = await store.placeOrder(order(ctx));
});

When("I place an order without a status", async ({ store, ctx }) => {
  const created = newOrder({ status: undefined });
  ctx.set("order", created);
  ctx.response = await store.placeOrder(created);
});

When("I place an order with status {string}", async ({ store, ctx }, status: string) => {
  const created = newOrder({ status });
  ctx.set("order", created);
  ctx.response = await store.placeOrder(created);
});

When("I read the order back", async ({ store, ctx }) => {
  ctx.response = await store.getOrder(order(ctx).id!);
});

When("I delete the order", async ({ store, ctx }) => {
  ctx.response = await store.deleteOrder(order(ctx).id!);
});

// The server is shared: a random ID from 11 to 999 may be someone else's order. Use one that GET says is free,
// so we never read (or delete!) another person's order by accident.
async function freeOrderId(store: StoreClient): Promise<number> {
  for (let attempt = 1; attempt <= 10; attempt++) {
    const id = randomOrderId();
    if ((await store.getOrder(id)).status === 404) return id;
  }
  throw new Error("Could not find a free order ID in 10 tries (the shared server has many orders).");
}

When("I read an order that doesn't exist", async ({ store, ctx }) => {
  ctx.response = await store.getOrder(await freeOrderId(store));
});

When("I delete an order that doesn't exist", async ({ store, ctx }) => {
  ctx.response = await store.deleteOrder(await freeOrderId(store));
});

When("I read the inventory", async ({ store, ctx }) => {
  ctx.response = await store.inventory();
});

// ---------------------------------------------------------------- Then
Then("the order read back matches the order placed", async ({ store, ctx }) => {
  const placed = order(ctx);
  const { status, body } = await store.getOrder(placed.id!);
  expect(status).toBe(200);
  const { shipDate, ...rest } = placed;           // the server stores the date in its own format
  expect(body).toMatchObject(rest);
});

Then("the order is gone", async ({ store, ctx }) => {
  expect((await store.getOrder(order(ctx).id!)).status).toBe(404);
});

Then("the inventory is a list of statuses with numbers", async ({ ctx }) => {
  const counts = Object.values(ctx.response.body ?? {});
  expect(counts.length, "statuses in the inventory").toBeGreaterThan(0);
  for (const count of counts) expect(typeof count).toBe("number");
});
