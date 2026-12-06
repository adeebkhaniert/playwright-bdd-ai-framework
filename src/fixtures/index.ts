// The one place that prepares everything a step can ask for. A step lists what it needs, e.g.
//   When("I read the pet back", async ({ pets, ctx }) => { ... })
// and Playwright creates it for that scenario, then cleans up afterwards. Every scenario gets fresh ones.
//
// To add a module (say /payment): write src/api/payment-client.ts, add it here, then use it in steps/payment.steps.ts.
import { test as base, createBdd } from "playwright-bdd";
import { ApiClient } from "../api/base-client.ts";
import { PetClient } from "../api/pet-client.ts";
import { StoreClient } from "../api/store-client.ts";
import { UserClient } from "../api/user-client.ts";
import { Cleanup } from "./cleanup.ts";
import { ScenarioContext } from "./context.ts";

type Fixtures = {
  ctx: ScenarioContext;        // what this scenario remembers between steps
  cleanup: Cleanup;            // deletes what this scenario created, even when it fails
  api: ApiClient;              // any request to any path: used by the common steps
  pets: PetClient;
  store: StoreClient;
  users: UserClient;
};

export const test = base.extend<Fixtures>({
  ctx: async ({}, use) => {
    await use(new ScenarioContext());
  },
  cleanup: async ({}, use, testInfo) => {
    const cleanup = new Cleanup();
    await use(cleanup);                      // the scenario runs here
    await cleanup.runAll(testInfo);          // then everything it created is deleted
  },
  api: async ({ request }, use, testInfo) => {
    await use(new ApiClient(request, testInfo));
  },
  pets: async ({ api, cleanup }, use) => {
    await use(new PetClient(api, cleanup));
  },
  store: async ({ api, cleanup }, use) => {
    await use(new StoreClient(api, cleanup));
  },
  users: async ({ api, cleanup }, use) => {
    await use(new UserClient(api, cleanup));
  },
});

export const { Given, When, Then, Before, After } = createBdd(test);
