# Use it in your own project

This guide plugs the framework into a different API and lets the AI write the first tests, with you reviewing every
file. The example is [Practice Software Testing](https://practicesoftwaretesting.com) ("Toolshop"), a public API made
for testers to practise on: replace its addresses with yours.

Pick an API that really stores data if you want end-to-end tests: on an API that forgets what you send, a test that
"creates, reads back, deletes" proves nothing.

## Where to put it

| Option | When |
|---|---|
| **A separate test repository** (clone or fork this one) | most teams: the tests have their own pipeline and can test any environment |
| **A folder inside your app's repository**, e.g. `api-tests/` | when the tests should change in the same pull request as the API |

Both work the same way: everything is inside this one folder, and it needs only Node.js 22.18+.

## 1. Get it and install

```bash
git clone https://github.com/adeebkhaniert/playwright-bdd-ai-framework toolshop-api-tests
cd toolshop-api-tests
npm ci
```

## 2. Remove the Petstore example module

The Petstore module is an example. Keep it while you learn, then remove it so it doesn't confuse people (or the test agent):

```bash
rm -r features/pet features/store features/user features/examples
rm steps/pet.steps.ts steps/store.steps.ts steps/user.steps.ts
rm src/api/pet-client.ts src/api/store-client.ts src/api/user-client.ts src/builders/*.ts
rm test-data/pets.xlsx test-data/users.xlsx test-data/orders.csv test-data/bodies/new-pet.json test-data/environments/petstore.json
rm schemas/*.schema.json
```

Then take the three Petstore clients out of `src/fixtures/index.ts`: their three `import` lines, the three lines in
`type Fixtures` (`pets`, `store`, `users`) and the three blocks in `base.extend` (`pets: async …`, `store: async …`,
`users: async …`). Keep `ctx`, `cleanup` and `api`: the common steps use them.

Start `bugs.md` with only its heading: it's for the bugs your tests find.

## 3. Your API and your AI

`test-data/environments/toolshop.json`:

```json
{
  "baseURL": "https://api.practicesoftwaretesting.com/",
  "spec": "https://api.practicesoftwaretesting.com/docs?api-docs.json",
  "headers": { "Accept": "application/json" }
}
```

`.env` (copy `.env.example`; it's git-ignored, never commit it):

```bash
ENV=toolshop
AI_PROVIDER=gemini
AI_API_KEY=your-key-here
AI_MODEL=gemini-3.5-flash-lite
```

Any provider works: see [ai-agents.md](ai-agents.md). A test-agent run sends 20–40 requests to the AI, so check your
plan's daily limit: a free tier can run out in the middle of a run (the agent then stops and prints what it did).

**Paths and the base URL.** Paths in steps are added to `baseURL`. If `baseURL` ends with part of the Swagger paths
(say `/api/v1/`), leave that part out in steps: `/api/v1/Books/{id}` is written `"/Books/1"`.

## 4. Your schemas

```bash
npm run schemas           # one file per schema of your Swagger file, in schemas/: your contract
```

## 5. Teach the AI your API, and check it learned

```bash
npm run setup             # one card per endpoint, and the search index
npm run ask -- "how do I put a product in a cart and check out as a guest?"
```

Copy `agents/chatbot/my-checks.example.json` to `agents/chatbot/my-checks.json`: questions about your API with the
endpoint that must be found, and "traps" your API doesn't cover. Then `npm run check`. If search fails here, the agent
will look in the wrong place too.

## 6. Let the agent write tests, and review them

```bash
npm run agent -- "GET /products/search"
npm run agent -- "POST /carts/{id}" "Corner cases: an unknown cart id, an unknown product id, a quantity of 0, a negative quantity, no product_id"
npm run agent -- "End-to-end: search a product, create a cart, add 2, change to 3, read it back, remove it, delete the cart, check it's gone"
```

The agent searches your API docs, writes its plan, then shows you every file before saving it. Answer `y`, or `n` and a
reason: it gets your reason and tries again. Read every line. Things to look for:

- an expectation that isn't on a card or in your task (a guessed status code, a field it saw once)
- a check that proves nothing (a schema with no required fields, "the field exists" when you know its value)
- a test that passes for the wrong reason (run it, then open the report and read what was really sent)
- no clean-up right after something is created, on a shared server
- dates, ids or facts it didn't see

## 7. Run it all

```bash
npm test
```

## When an area grows

Give it a module (client, builder, business steps): [add-a-module.md](add-a-module.md).

## Getting framework updates later

If you cloned this repository, `git pull` brings framework updates. Files you made your own (`bugs.md`, your features)
may conflict with the examples: keep yours. If you copied the folder instead, copy the changed files from here.
