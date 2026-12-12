# Playwright BDD + AI test framework (API)

A ready-to-use API test framework: **Playwright + Cucumber (Gherkin)**, with reusable steps, data-driven tests from
Excel / CSV / JSON, schema validation, API chaining for end-to-end scenarios, a CI pipeline, and optional AI helpers (an API-docs chatbot, an MCP server, a test-writing agent
and a CI triage note). It is organised the way real QA teams organise their test code: one layer per job,
so you change one place when something changes.

It tests the public [Swagger Petstore](https://petstore3.swagger.io) as an example. Point it at your own API in a few minutes.

**Watch it work:** [episode 7 on YouTube](https://youtu.be/7p9BfelXhEo) plugs it into a new API, and the agent writes
three tests that pass on the first run, keeps up when the API changes overnight, and finds a real bug in the docs.
The other six episodes, which build the pieces step by step, are in [the playlist](https://www.youtube.com/playlist?list=PLFE5aZlshbQI).

![The test agent in a real run from episode 7: it plans from the API docs, you approve, it writes the feature file, the code checks it and runs it, and the code reports what really happened](docs/agent-demo.gif)

> UI tests are not part of this framework. They'll come in a separate series.

---

## Quick start

You need **Node.js 22.18 or newer**.

```bash
npm ci
npm test                  # bddgen turns the .feature files into tests, then Playwright runs them
                          # no setup needed for the example API; .env is only for your own API and the AI
npm run report            # open the HTML report
```

`npm test` runs every scenario. The known Petstore bugs are tagged `@fail`, so they count as passing *while the bug
is still there* (see [bugs.md](bugs.md)). Other ways to run:

```bash
npm run test:smoke                            # only @smoke
npm run test:pet                              # only @pet (also test:store, test:user)
npm run test:schema                           # only the schema checks (@schema)
npx bddgen && npx playwright test --grep "@data-driven"
npx bddgen && npx playwright test --grep-invert "@fail"    # everything except the known bugs
```

---

## The folders

```
playwright-bdd-ai-framework/
├── features/            WHAT we test, in plain English (Gherkin). One folder per area of the API.
│   ├── pet/ store/ user/
│   └── examples/        scenarios that use only the common steps (incl. an end-to-end chain): copy them
├── steps/               HOW each sentence runs
│   ├── common/          plug-and-play steps that work on ANY REST API (request, response, data, chaining)
│   └── pet.steps.ts …   business steps for one area ("Given a new pet named Rex")
├── src/                 the reusable code the steps call
│   ├── api/             one client per area. The only place that knows paths like "store/order/{id}"
│   ├── builders/        valid test objects with safe defaults: newPet({ status: "sold" })
│   ├── data/            readers for Excel, CSV and JSON test data
│   ├── fixtures/        what each scenario gets: the clients, its memory (ctx), and automatic cleanup
│   ├── hooks/           what happens around every scenario (extra report details on failure)
│   └── utils/           placeholders, random data, JSON paths, schema checks, request logging
├── schemas/             stored JSON schemas (pet.schema.json …): your contract. npm run schemas exports them from Swagger
├── test-data/           data, not code
│   ├── environments/    one file per environment: petstore.json, dev.json, staging.json …
│   ├── bodies/          JSON request bodies
│   └── *.xlsx *.csv     data-driven cases, one row per case
├── agents/              the AI helpers (optional: the tests never need them)
│   ├── ai/              one switch for Gemini, OpenAI, Azure OpenAI, Ollama or Claude
│   ├── rag/             turns your Swagger file into "cards" and a search index
│   ├── chatbot/         ask questions about your API, answered only from the cards
│   ├── mcp/             gives Copilot, Claude Code or Cursor a "search the API docs" tool
│   ├── test-agent/      an agent that writes and runs new scenarios, and asks you before it writes
│   └── triage/          after a failed CI run: a short note, "our test or the API?"
├── pipeline/            the CI summary script and notes
├── .github/workflows/   the GitHub Actions pipeline
├── docs/                how-to guides
├── bugs.md              the bugs the tests found, each linked to a @fail @bug-N scenario
├── framework.config.ts  every setting, read once from .env and test-data/environments
└── playwright.config.ts where the features are, reports, retries
```

### How one step runs

```
features/pet/pet.feature        When I change the pet's status to "sold"
        ↓
steps/pet.steps.ts              When("I change the pet's status to {string}", ...)   ← short: calls a client
        ↓
src/api/pet-client.ts           pets.update(pet)                                      ← knows the path: PUT pet
        ↓
src/api/base-client.ts          api.send("PUT", "pet", { json })                      ← sends it, times it, logs it
        ↓
reports/                        every request and response is attached to the scenario in the report
```

If the API changes a path, you change one client. If a scenario changes, you change one feature file.
Steps stay short, so non-developers can read them and developers can reuse them.

---

## Use it on your own API (plug and play)

The full walk-through, with a real second API: [docs/use-in-your-project.md](docs/use-in-your-project.md). In short:

1. **Your environment.** Copy `test-data/environments/example.json` to `test-data/environments/dev.json` and set your `baseURL`
   and `spec`, your Swagger / OpenAPI file (a URL or a file path, JSON or YAML; used by the schema step and the AI helpers).
   In `.env` (copy it from `.env.example`): `ENV=dev`. If your API needs a login: `API_AUTH_HEADER=Authorization: Bearer your-token-here` (in `.env`, never in a file you commit).
2. **Your first feature, with no code.** Copy `features/examples/plug-and-play.feature`, change the paths and fields, run `npm test`.
3. **When it grows,** add a module for each area of your API: a client, a builder, business steps and features.
   See [docs/add-a-module.md](docs/add-a-module.md).

### The common steps (work on any API)

`npm run steps` prints every step the framework knows. The ones in `steps/common/`:

| Step | What it does |
|---|---|
| `Given the request header "X-Id" is "{random}"` | a header for the next request |
| `Given the query parameter "status" is "sold"` | a query parameter for the next request |
| `Given the request body is:` + a `"""` block | a JSON body written in the feature |
| `Given the request body is the file "new-pet.json"` | a JSON body from `test-data/bodies/` |
| `Given the data row "PET-01" from "pets.xlsx" sheet "add"` | load one row of test data (also `.csv`, `.json`) |
| `Given the request body is the data row` | send that row as the JSON body |
| `When I send a POST request to "/pet"` | send it (any method, any path) |
| `And afterwards, clean up with a DELETE request to "/pet/{petId}"` | delete it after the scenario, even if it fails |
| `And afterwards, clean up with a DELETE request to "/products/{productId}" with the header "Authorization" set to "Bearer {token}"` | the same, for a delete that needs a login |
| `Then the response status is 200` / `is one of "400, 422"` | the status |
| `Then the response field "category.name" is "Dogs"` | a field (also `contains`, `exists`, `does not exist`) |
| `Then the response is a list with at least 1 item` | a list |
| `Then the response list has an item with "name" = "Rex"` | an item in a list |
| `Then the response matches the "Pet" schema` | the body matches the schema in your Swagger file |
| `Then the response matches the schema file "pet.schema.json"` | the body matches a schema stored in `schemas/` |
| `Then every item in the response list matches the schema file "pet.schema.json"` | the same, for every item of a list |
| `Given the request body matches the schema file "pet.schema.json"` | check OUR body before sending it (wrong types in test data) |
| `Then the response time is under 2000 ms` | speed |
| `And I save the response field "id" as "petId"` | remember a value for later steps (also the whole response, a header, or part of a text) |
| `Given the request body is the saved "pet"` + `the request body field "status" is "sold"` | send a saved response back with fields changed |
| `Given the request headers are:` / `the query parameters are:` / `the request body fields are:` + a table | many values at once |

### Placeholders

Use them in step text, JSON bodies and data cells:

| Placeholder | Becomes |
|---|---|
| `{petId}` | a value saved earlier in the scenario |
| `{row.category.name}` | a field of a saved object (the data row is saved as `row`) |
| `{random}` | a new unique name, e.g. `qa_m3k9x2_4821` |
| `{randomId}` | a new random number (stays a number in JSON) |
| `{randomInt:11:999}` | a new random whole number in a range (for IDs that must be in a range) |
| `{today}` | today's date, e.g. `2026-12-07` |
| `{env:ADMIN_PASSWORD}` | a value from `.env` (or your CI secrets): logins, passwords and tokens never go in a test file |

### Tags

| Tag | Meaning |
|---|---|
| `@smoke` | the quick check: run it first |
| `@pet` `@store` `@user` | the area (on the Feature line, so every scenario gets it) |
| `@data-driven` | data comes from a file in `test-data/` |
| `@schema` | a schema check (`npm run test:schema`) |
| `@chaining` | an end-to-end scenario that chains values between requests |
| `@fail @bug-4` | a known bug: the scenario expects the correct behaviour, and is expected to fail until the bug is fixed |
| `@mode:serial` | the scenarios in this feature run one after another, not in parallel |

When a `@fail` scenario starts passing, the run fails and the summary says "Known bug no longer fails: is it fixed?".
Check by hand, then remove `@fail` and update `bugs.md`.

### Data-driven tests

Keep the cases in Excel, CSV or JSON, one row per case, and list the case IDs in the feature's `Examples:` table.
Nested fields use column names like `category.name`, `photoUrls[0]`, `tags[0].name`. An empty cell leaves the field out.
See [docs/data-driven.md](docs/data-driven.md).

### Schema validation

Two ways: against the Swagger file (`the response matches the "Pet" schema`, always the latest docs), or against a
schema stored in `schemas/` (`the response matches the schema file "pet.schema.json"`, your contract in git, also for
APIs with no Swagger file). `npm run schemas` copies the Swagger schemas into `schemas/` to start from.
See [schemas/README.md](schemas/README.md).

### API chaining (end-to-end)

Save a value from a response (a field, the whole body, a header, part of a text), then use `{name}` in any later
path, header, query or body, or send a saved response back with fields changed. See [docs/api-chaining.md](docs/api-chaining.md)
and `features/examples/end-to-end-chaining.feature`.

### Reports

After every run, in `reports/` (git ignores it):

- `reports/html/`: the Playwright report, every request and response attached to its scenario (`npm run report`)
- `reports/cucumber.html`: a Cucumber-style report, by feature and scenario
- `reports/results.json`: for the pipeline summary and the AI triage

---

## The AI helpers (optional)

None of the tests need AI. These are extra tools. Copy `.env.example` to `.env` and set `AI_PROVIDER` and `AI_API_KEY` first.

| Command | What it does |
|---|---|
| `npm run setup` | read your Swagger file, make one "card" per endpoint, build the search index (in `data/`, git-ignored) |
| `npm run ask -- "how do I cancel an order?"` | one question, answered only from the cards |
| `npm run chat` | a conversation about your API |
| `npm run check` | test the chatbot on your API with your own questions (`agents/chatbot/my-checks.json`) |
| `npm run mcp` | the MCP server, for Copilot / Claude Code / Cursor |
| `npm run agent -- "GET /pet/findByTags"` | the test agent: shows its plan, then writes, checks and runs a new feature; you approve the plan and the result |
| `npm run agent -- "End-to-end: add a pet, order it, delete it"` | the same, for a journey or corner cases in plain English: it finds the endpoints in your API docs itself |
| `npm run changes` | after the API changed: what changed, which scenarios use it, which stored schemas no longer match (no AI) |
| `npm run agent -- "Update our tests for the API changes"` | the test agent explains the changes, plans, and updates the cards, schemas (with your yes) and tests |
| `npm run triage` | the AI note about the last run's failures (the pipeline runs it after a failed run) |

Which AI, the safety rules, and the MCP setup: [docs/ai-agents.md](docs/ai-agents.md).

---

## The pipeline

`.github/workflows/tests.yml` runs the tests on every push to `main`, every pull request, and by hand. A nightly run is
built in too; it is paused for now (see below), and you turn it back on by removing the `#` in front of `schedule:` and `cron:`.
After each run: a summary table on the run page, the reports as a downloadable artifact, and (only after a failure,
only with the `AI_API_KEY` secret) the AI triage note. See [docs/run-in-ci.md](docs/run-in-ci.md).

**If a test fails that you didn't touch:** the example tests call the public Petstore demo server, which anyone can
change and which sometimes breaks. In December 2026 some of its endpoints answered 500 for days at a time (the user endpoints,
`GET /pet/findByTags`, `GET /store/inventory`), so the scenarios for those endpoints fail. That is the
server, not your setup: check with `curl -i https://petstore3.swagger.io/api/v3/user/nobody-here`. That's also why the
nightly run is paused. On your own API, turn it back on.

---

## Privacy and safety

- Your keys stay in `.env`. Git ignores it. Never commit it or share it. In CI, use secrets.
- The request log in the report hides `Authorization`, `Cookie` and token headers.
- Cards and the search index are saved in `data/`, which git ignores.
- With `ollama` for the AI, nothing leaves your computer.
- Check your company's rules before you send internal API documentation to an outside AI service.

## Postman

Not yet. A later video will use this framework together with Postman collections.

## Licence

MIT
