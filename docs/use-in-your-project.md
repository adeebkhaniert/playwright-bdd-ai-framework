# Use it in your own project

This guide plugs the framework into a different API. The example is the public
[FakeRESTApi](https://fakerestapi.azurewebsites.net) "Books" API; replace its addresses with yours.

## Where to put it

| Option | When |
|---|---|
| **A separate test repository** (clone or fork this one) | most teams: the tests have their own pipeline and can test any environment |
| **A folder inside your app's repository**, e.g. `api-tests/` | when the tests should change in the same pull request as the API |

Both work the same way: everything is inside this one folder, and it needs only Node.js 22.18+.

## 1. Get it and install

```bash
git clone https://github.com/adeebkhaniert/playwright-bdd-ai-framework books-api-tests
cd books-api-tests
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

Start `bugs.md` empty: it's for the bugs your tests find. `steps/common/`, `src/utils/`, `src/data/`, `agents/`
and `pipeline/` stay as they are: they work on any API.

## 3. Your environment

`test-data/environments/books.json`:

```json
{
  "baseURL": "https://fakerestapi.azurewebsites.net/api/v1/",
  "spec": "https://fakerestapi.azurewebsites.net/swagger/v1/swagger.json",
  "headers": { "Accept": "application/json" }
}
```

```bash
cp .env.example .env      # then set ENV=books (and your AI key, if you use the AI helpers)
```

**Paths and the base URL.** Paths in steps are added to `baseURL`. Here `baseURL` ends with `/api/v1/`, so the
Swagger path `/api/v1/Books/{id}` is written `"/Books/1"` in a step. One environment file per environment
(`dev.json`, `staging.json` …): the features don't change, only `ENV`.

**Login.** If your API needs a token, put it in `.env` as `API_AUTH_HEADER=Authorization: Bearer your-token-here`
(in CI, a secret). If the token comes from a login request, get it in the scenario and use it in a header:
see [api-chaining.md](api-chaining.md).

## 4. Your schemas

```bash
npm run schemas           # one file per schema of your Swagger file, in schemas/
```

## 5. Your first feature, with no code

Write it with the common steps (`npm run steps` lists them). `features/books/books.feature`:

```gherkin
@books
Feature: Books

  @smoke @schema
  Scenario: A book matches the stored schema
    When I send a GET request to "/Books/1"
    Then the response status is 200
    And the response matches the schema file "book.schema.json"
```

```bash
npm test
```

## 6. Your data

Put data files in `test-data/` with a `case` column. Use Excel or JSON when types matter: CSV cells are always text.
Add `the request body matches the schema file "book.schema.json"` to catch test data with wrong types.
See [data-driven.md](data-driven.md).

## 7. The AI helpers, on your API

```bash
npm run setup             # cards and search index from YOUR Swagger file
npm run ask -- "how do I find the authors of a book?"
npm run agent -- "GET /api/v1/Users/{id}"
```

Copy `agents/chatbot/my-checks.example.json` to `agents/chatbot/my-checks.json` and write questions about your API,
then `npm run check`. Which AI to use: [ai-agents.md](ai-agents.md).

## 8. When an area grows

Give it a module (client, builder, business steps): [add-a-module.md](add-a-module.md).

## Getting framework updates later

If you cloned this repository, `git pull` brings framework updates. Files you made your own (`bugs.md`, your features)
may conflict with the examples: keep yours. If you copied the folder instead, copy the changed files from here.
