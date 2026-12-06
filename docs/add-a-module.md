# Add a module (a new area of your API)

The common steps can test any endpoint with no code. When an area of your API gets many scenarios, give it a
**module**: four small files, one per layer. The example below adds a module for an imaginary `/customers` API.
Copy the pet or store module the same way.

| Layer | File | Its one job |
|---|---|---|
| Client | `src/api/customer-client.ts` | knows the paths and cleans up what it creates |
| Builder | `src/builders/customer.builder.ts` | makes a valid customer with safe defaults |
| Steps | `steps/customer.steps.ts` | business sentences, each calling the client |
| Feature | `features/customer/customer.feature` | the scenarios, in plain English |

Plus one line in `src/fixtures/index.ts`, so steps can ask for the client.

## 1. The client

The only file that knows the `/customers` paths. If a path changes, you change it here and nowhere else.

```ts
// src/api/customer-client.ts
import type { ApiClient } from "./base-client.ts";
import type { Cleanup } from "../fixtures/cleanup.ts";

export type Customer = { id: number; name?: string; email?: string };

export class CustomerClient {
  constructor(private api: ApiClient, private cleanup: Cleanup) {}

  create(customer: Customer) {
    this.cleanup.add(`delete customer ${customer.id}`, () => this.api.delete(`customers/${customer.id}`));
    return this.api.post("customers", { json: customer });
  }

  get(id: number | string) {
    return this.api.get(`customers/${id}`);
  }
}
```

`ApiClient` already does the hard parts: the base URL and headers from your environment, timing,
and attaching every request and response to the report. Use `{ query }`, `{ headers }`, `{ json }`, `{ form }` or `{ binary }`.

## 2. The builder

```ts
// src/builders/customer.builder.ts
import type { Customer } from "../api/customer-client.ts";
import { randomId, uniqueName } from "../utils/random.ts";

export function newCustomer(changes: Partial<Customer> = {}): Customer {
  const name = uniqueName("customer");
  return { id: randomId(), name, email: `${name}@example.com`, ...changes };
}
```

A test only says what's special about its data: `newCustomer({ email: undefined })` is "a customer without an email".

## 3. Register the client

```ts
// src/fixtures/index.ts
import { CustomerClient } from "../api/customer-client.ts";

type Fixtures = {
  // ...
  customers: CustomerClient;
};

export const test = base.extend<Fixtures>({
  // ...
  customers: async ({ api, cleanup }, use) => {
    await use(new CustomerClient(api, cleanup));
  },
});
```

## 4. The steps

Each step is a few lines: get what it needs, call the client, remember the response.

```ts
// steps/customer.steps.ts
import { expect } from "@playwright/test";
import { Given, When, Then } from "../src/fixtures/index.ts";
import type { Customer } from "../src/api/customer-client.ts";
import { newCustomer } from "../src/builders/customer.builder.ts";

Given("a new customer", async ({ ctx }) => {
  ctx.set("customer", newCustomer());
});

When("I create the customer", async ({ customers, ctx }) => {
  ctx.response = await customers.create(ctx.get<Customer>("customer"));
});

Then("the customer can be read back", async ({ customers, ctx }) => {
  const sent = ctx.get<Customer>("customer");
  const { status, body } = await customers.get(sent.id);
  expect(status).toBe(200);
  expect(body).toMatchObject(sent);
});
```

`ctx` is the scenario's memory: `ctx.set` / `ctx.get` for your own values, `ctx.response` for the last response,
so the common steps (`Then the response status is 200`) work after your steps too.

## 5. The feature

```gherkin
# features/customer/customer.feature
@customer
Feature: Customers

  @smoke
  Scenario: A new customer can be read back
    Given a new customer
    When I create the customer
    Then the response status is 200
    And the response matches the "Customer" schema
    And the customer can be read back
```

Run it:

```bash
npx bddgen && npx playwright test --grep @customer
```

If a step has no code yet, `bddgen` stops and prints the missing step with a code snippet to start from.

## Rules that keep the framework clean

- Steps never contain URLs. Clients do.
- A new step goes in its area's step file. `steps/common/` is only for steps that work on any API.
- Expect only what the API documentation says. If the API does something else, it's a bug: write it in `bugs.md`
  and tag the scenario `@fail @bug-N`. Never change an expectation just to make a test pass.
- Every scenario cleans up what it creates. Clients register the delete when they create something.
- Before you write a new step, run `npm run steps`: it may already exist.
