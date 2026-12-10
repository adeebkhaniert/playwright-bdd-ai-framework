# The AI helpers

Everything AI is in `agents/`. The tests never need it: delete the folder and `npm test` still works.

```
agents/
├── ai/           config.ts reads the AI settings from .env; index.ts gives the rest ask(), embed() and toolChat()
│   └── providers/   gemini.ts, openai.ts (also Azure OpenAI, OpenRouter, Groq, LM Studio, Ollama), claude.ts, claude-code.ts
├── rag/          cards.ts: one text "card" per endpoint · search.ts: find the right cards · setup.ts: npm run setup
├── changes/      compare.ts, changes.ts: npm run changes, what changed in the API and which tests it touches
├── chatbot/      rag.ts: answers only from the cards · ask.ts, chat.ts, check.ts: the npm commands
├── mcp/          server.ts: the cards as a tool for Copilot, Claude Code, Cursor
├── test-agent/   agent.ts: writes and runs scenarios · checks.ts: the checks on every file it writes · bugs.ts: bugs.md
│                 steps-catalog.ts: the step list it (and npm run steps) uses
└── triage/       triage.ts: the AI note after a failed run
```

All of them read the same Swagger file (`spec` in your environment file, or `SPEC` in `.env`) and turn it into the same cards, so the chatbot, the agent
and the triage note all work from the API's own documentation.

## Choose the AI

In `.env`:

| `AI_PROVIDER` | What it is | Notes |
|---|---|---|
| `gemini` | Google Gemini | Has a free tier. The default model is `gemini-3.1-flash-lite`. |
| `openai` | OpenAI, and services that copy its API | Set `AI_MODEL`. For Azure OpenAI, OpenRouter, Groq or LM Studio, also set `AI_BASE_URL`. |
| `ollama` | models on your own computer | Free, nothing leaves your machine. Set `AI_MODEL`, e.g. `llama3.2`. |
| `claude` | Anthropic Claude, through its API | Sign in once with `ant auth login`, or set `AI_API_KEY`. Claude has no search model: also set `EMBED_PROVIDER`. |
| `claude-code` | Claude, through Claude Code and your Claude subscription | No key: install Claude Code and sign in once by running `claude`. `AI_MODEL` is `sonnet` (default) or `opus`. It uses your plan's usage limits, and each agent turn takes a few seconds longer (it starts `claude -p`). Also set `EMBED_PROVIDER`. |

Searching the cards needs an embedding model. By default it's the same provider. `EMBED_PROVIDER=none` uses plain
keyword search, with no AI at all. If you change it, run `npm run setup` again.

**Which model for the test agent?** We measured it on the same tasks in fresh projects (Toolshop API): on a long
end-to-end journey, Claude through `claude-code` was right the first time in 3 of 3 runs, `gemini-3.5-flash-lite`
(free) in 6 of 14. Simple one-endpoint tasks went well on both. The free Gemini tier allows 500 requests a day for
that model, about one round of tasks; its bigger models allow 20 a day, too few for one long task.

## The chatbot

```bash
npm run setup                                   # once, and again whenever the API changes
npm run ask -- "how do I cancel an order?"
npm run chat
```

It answers only from the cards and says so when the documentation doesn't cover a question.
To test it on your API: copy `agents/chatbot/my-checks.example.json` to `agents/chatbot/my-checks.json`, write
questions with the endpoint that must be found, and "traps" your API doesn't cover. Then `npm run check`
(exit code 1 if a check fails, so it can run in CI).

## The MCP server (Copilot, Claude Code, Cursor)

It gives your AI assistant three tools: `search_api_docs`, `get_endpoint`, `list_endpoints`. The assistant's own AI
writes the answer; this only finds the cards. Run `npm run setup` once first.

- **VS Code + GitHub Copilot:** open this folder. `.vscode/mcp.json` is already here. In Copilot Chat, Agent mode, turn on the `api-docs` tools.
  Copilot Business or Enterprise: your admin must turn on the policy "MCP servers in Copilot".
- **Claude Code:** `claude mcp add api-docs -- node /full/path/to/this/folder/agents/mcp/server.ts`
- **Cursor and others:** the same command in their MCP settings.

## The test agent

Run `npm run setup` first: the agent searches your API docs with the same index as the chatbot.

```bash
# tests for endpoints you name
npm run agent -- "GET /pet/findByTags" "DELETE /pet/{petId}"

# an endpoint plus what you want covered (corner cases, rules from your team)
npm run agent -- "POST /pet" "Corner cases: a pet without a name, a pet with a wrong type of id, an unknown id"

# a journey in plain English: it finds the endpoints itself with search_api_docs
npm run agent -- "End-to-end: add a pet, order it, check the order, delete the pet, check it's gone"
```

Each argument is either an endpoint (`METHOD /path`) or plain English; you can mix them.

### You approve two things

1. **The plan.** The agent reads the cards (`search_api_docs`, `read_card`), the step list, the schema files and the
   features in that area, then shows its plan: one line per scenario, the requests it sends, where each expectation
   comes from (a card line, or your task), and every file it will create or change. Then **your task, point by
   point**: the code splits your sentence into numbered parts, and the plan gives the exact step that proves each one.
   A plan that leaves a part without a step, or "checks" something with only a status code, goes back to the agent
   before you see it. Nothing is written before you say `y`. Say `n` and what to change, and it plans again.
2. **The result.** When it's done, the **code** (not the AI) runs every changed feature once more and prints what
   really happened. You answer `y` to keep the changes, or `n` and every file is put back as it was.

In between, it works on its own: it writes the files of the plan, runs them, and fixes its own mistakes. If it finds
a bug and needs a scenario the plan didn't have, it shows you the changed plan first.

### The checks it can't skip

Every file it writes goes through checks in plain code ([agents/test-agent/checks.ts](../agents/test-agent/checks.ts)).
Each one is a mistake a reviewer would otherwise catch by hand:

| The check | Why |
|---|---|
| every step sentence exists in `steps/` | no "undefined step" at run time |
| every status code it expects is on the endpoint's card | no guessed expectations |
| no list steps on a response that is an object (a page with its list in `data`) | the most common mix-up |
| the schema file exists, is the one the card names, and isn't the only check when it has no required fields | a schema with no required fields passes on `{}` |
| a clean-up is registered right after the id is saved, once, with a login header when the card says the endpoint needs one | if a step fails first, the data would stay on the server |
| something created is also deleted | the server is shared |
| no real id from the server written into a test, outside a scenario about an unknown id | ids change when the data is reset |
| a corner case changes one thing: the rest of the request is valid, and only one id is made up | otherwise the API refuses it for another reason |
| a documented response body gets at least one check, and not only on fields the docs don't describe | that's where the API and its docs disagree |
| no password or token written in a test (use `{env:NAME}`) | secrets belong in `.env` or your CI's secret store |
| tags on their own line, not in a scenario's name | a tag in the name does nothing |
| `@fail` always comes with `@bug-N`, and bug N is in `bugs.md` | every known bug can be traced |
| a step file's imports point to real files | no broken step files |

It **can't finish** until those checks pass, every feature it wrote was run after its last change and passed
(a scenario tagged `@fail @bug-N` passes while the bug is there), and every request and step of the approved plan is
still in the features: a failing test is fixed, not deleted. After three refused attempts it stops, and the summary
says what is left.

### Bugs

When the API does something else than its card says, the agent checks it by hand, then calls `report_bug`. The
**code** writes the bug in `bugs.md` in one format (endpoint, what the Swagger file says, steps, expected, actual,
the scenario, "docs mismatch" or "API bug", and the real date of the run), and gives it the next number. The scenario
that expects the documented behaviour is tagged `@fail @bug-N`, and it must end with the request that shows the bug,
so the rest of a journey still runs in its own scenario. A bug needs a promise of the docs: a documented field
missing, a wrong type, a wrong status, a value outside the listed ones. The text under a response code ("200: Item
added") and a field's example are not promises. A bug the agent filed but no scenario carries at the end (it found its
test was wrong) is taken out of `bugs.md` again by the code.

Fields a test checks that the docs don't describe (seen in real responses) are listed in the summary: they show
where your docs are behind.

### When the API changes

```bash
npm run setup          # read the new Swagger file: it says how many endpoints changed (in the docs of each endpoint)
npm run changes        # what changed (was / now), which scenarios use it, which stored schema files no longer match
npm run agent -- "Update our tests for the API changes"
```

`npm run changes` is plain code, no AI. The agent gets the same report (`api_changes`), and its plan says, for each
change, what changed, which tests it touches, and what it will do: update a scenario, add one (a new required field:
a scenario without it; a new auth header: a scenario without it), or update a stored schema file. Schema files are
your contract: the plan marks them `CONTRACT CHANGE`, and only your `y` lets it update them (`update_schema`).

A change the Swagger file doesn't show yet (your team told you about it):

```bash
npm run agent -- "POST /carts now needs the header X-Store-Id. Update our tests."
```

The agent adds a **team note** to that endpoint's card (`api-notes.json`, in git, with the date) and rebuilds the
search index, so the chatbot and the next agent run know it too. Then it updates the tests.

### What it may never do

Write in `src/`, `steps/common/`, the config files or `.env`; write `schemas/` or `bugs.md` directly (only through
`update_schema` and `report_bug`); write a file that isn't in the approved plan; replace a file it hasn't read; send a
request that changes data before the plan is approved; touch anything outside this folder. In CI, or with no terminal,
there's nobody to approve, so it doesn't start.

## The triage note

```bash
npm run triage
```

After a run with failures, it reads `reports/results.json`, the failing scenarios, the cards and `bugs.md`, and
writes a short note for each failure: is the expectation on the card, is the test data right, which one request to
send by hand, and a verdict ("probably our test", "probably the API" or "can't tell"). It has no tools: it can't
change code, re-run tests or file bugs. Everything from the run is marked as data, not instructions, so text in a
failure message can't steer it. The pipeline runs it only when tests fail.
