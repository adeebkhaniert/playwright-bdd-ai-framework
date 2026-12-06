// Domain steps for /pet: short business sentences. Each one calls the pet client and a builder, nothing else.
// Pets are remembered by name, so a scenario can have more than one ("first" and "second").
import { expect } from "@playwright/test";
import { Given, When, Then } from "../src/fixtures/index.ts";
import type { ScenarioContext } from "../src/fixtures/context.ts";
import type { Pet, PetClient } from "../src/api/pet-client.ts";
import { newPet } from "../src/builders/pet.builder.ts";
import { randomId } from "../src/utils/random.ts";
import { getRow } from "../src/data/read-data.ts";

// The pet a step talks about: by name, or the last one made.
function pet(ctx: ScenarioContext, name?: string): Pet {
  return ctx.get<Pet>(name ? `pet:${name}` : "pet");
}

async function addPet(pets: PetClient, ctx: ScenarioContext, changes: Partial<Pet>) {
  const created = newPet(changes);
  const response = await pets.add(created);
  expect(response.status, `could not add the pet for this scenario: ${response.text.slice(0, 200)}`).toBe(200);
  ctx.set("pet", created);
  ctx.set(`pet:${created.name}`, created);
  ctx.set("petId", created.id);
}

// ---------------------------------------------------------------- Given: pets this scenario needs
Given("a new pet named {string}", async ({ pets, ctx }, name: string) => {
  await addPet(pets, ctx, { name });
});

Given("a new pet named {string} with status {string}", async ({ pets, ctx }, name: string, status: string) => {
  await addPet(pets, ctx, { name, status });
});

Given("a new pet named {string} with tag {string}", async ({ pets, ctx }, name: string, tag: string) => {
  await addPet(pets, ctx, { name, tags: [{ id: 1, name: tag }] });
});

// Data-driven: the row IS the pet (columns like "category.name" and "photoUrls[0]" build the nested fields).
Given("the pet {string} from {string} sheet {string}", async ({ ctx }, id: string, file: string, sheet: string) => {
  const row = ctx.fillDeep(await getRow(file, sheet, id)) as Pet;
  ctx.set("pet", row);
});

// ---------------------------------------------------------------- When: adding pets
When("I add the pet", async ({ pets, ctx }) => {
  ctx.response = await pets.add(pet(ctx));
});

When("I add a pet without a {string}", async ({ pets, ctx }, field: string) => {
  ctx.response = await pets.add(newPet({ [field]: undefined }));
});

When("I add a pet with status {string}", async ({ pets, ctx }, status: string) => {
  ctx.response = await pets.add(newPet({ status }));
});

// ---------------------------------------------------------------- When: reading, changing, deleting
When("I read the pet back", async ({ pets, ctx }) => {
  ctx.response = await pets.get(pet(ctx).id);
});

When("I read a pet that doesn't exist", async ({ pets, ctx }) => {
  ctx.response = await pets.get(randomId());
});

When("I change the pet's status to {string}", async ({ pets, ctx }, status: string) => {
  const changed = { ...pet(ctx), status };
  ctx.response = await pets.update(changed);
  ctx.set("pet", changed);
});

When("I delete the pet", async ({ pets, ctx }) => {
  ctx.response = await pets.remove(pet(ctx).id);
});

When("I rename the pet to {string} with the form", async ({ pets, ctx }, name: string) => {
  ctx.response = await pets.updateWithForm(pet(ctx).id, { name });
});

When("I change the pet's status to {string} with the form", async ({ pets, ctx }, status: string) => {
  ctx.response = await pets.updateWithForm(pet(ctx).id, { status });
});

// ---------------------------------------------------------------- When: searching
When("I search pets by status {string}", async ({ pets, ctx }, status: string) => {
  ctx.response = await pets.findByStatus(status);
});

// "tag1" or "tag1,tag2" (the card: "Multiple tags can be provided with comma separated strings")
When("I search pets by tags {string}", async ({ pets, ctx }, tags: string) => {
  ctx.response = await pets.findByTags(tags.split(","));
});

When("I search pets by tags {string} and {string} as separate parameters", async ({ pets, ctx }, a: string, b: string) => {
  ctx.response = await pets.findByTagsRepeated([a, b]);
});

When("I search pets by tags without a tag", async ({ pets, ctx }) => {
  ctx.response = await pets.findByTags([]);
});

// ---------------------------------------------------------------- When: images
When("I upload an image for the pet", async ({ pets, ctx }) => {
  ctx.response = await pets.uploadImage(pet(ctx).id, Buffer.from("not really an image"), "a test photo");
});

When("I upload no file for the pet", async ({ pets, ctx }) => {
  ctx.response = await pets.uploadImage(pet(ctx).id, undefined, "a test photo");
});

When("I upload an image for a pet that doesn't exist", async ({ pets, ctx }) => {
  ctx.response = await pets.uploadImage(randomId(), Buffer.from("not really an image"));
});

// ---------------------------------------------------------------- Then
Then("reading the pet back gives the same data", async ({ pets, ctx }) => {
  const sent = pet(ctx);
  const { status, body } = await pets.get(sent.id);
  expect(status).toBe(200);
  expect(body).toMatchObject(sent);
});

Then("the search results include the pet", async ({ ctx }) => {
  const ids = (ctx.response.body ?? []).map((p: Pet) => p.id);
  expect(ids, "the pets found").toContain(pet(ctx).id);
});

Then("the search results include the pet named {string}", async ({ ctx }, name: string) => {
  const ids = (ctx.response.body ?? []).map((p: Pet) => p.id);
  expect(ids, "the pets found").toContain(pet(ctx, name).id);
});

Then("the pet's status is {string}", async ({ pets, ctx }, status: string) => {
  const { body } = await pets.get(pet(ctx).id);
  expect(body?.status).toBe(status);
});

Then("the pet's name is {string}", async ({ pets, ctx }, name: string) => {
  const { body } = await pets.get(pet(ctx).id);
  expect(body?.name).toBe(name);
});

Then("the pet is gone", async ({ pets, ctx }) => {
  expect((await pets.get(pet(ctx).id)).status).toBe(404);
});

// The card: uploadImage returns an ApiResponse with code, type and message
Then("the response is an upload result with code, type and message", async ({ ctx }) => {
  expect(Object.keys(ctx.response.body ?? {})).toEqual(expect.arrayContaining(["code", "type", "message"]));
});
