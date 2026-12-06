// Code that runs around every scenario. (Cleanup is a fixture, in src/fixtures/cleanup.ts, because a fixture
// still runs when a step throws an error half-way.)
import { After } from "../fixtures/index.ts";

// When a scenario fails, attach the values it saved ({petId} and so on), so the report shows what it was working with.
After(async ({ ctx, $testInfo }) => {
  if ($testInfo.status === $testInfo.expectedStatus) return;
  const saved = ctx.all();
  if (Object.keys(saved).length === 0) return;
  await $testInfo.attach("saved values", { body: JSON.stringify(saved, null, 2), contentType: "application/json" });
});
