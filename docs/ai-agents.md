# The AI helpers

Everything AI is in `agents/`. The tests never need it: delete the folder and `npm test` still works.

```
agents/
├── ai/           config.ts reads the AI settings from .env; index.ts gives the rest ask(), embed() and toolChat()
│   └── providers/   gemini.ts, openai.ts (also Azure OpenAI, OpenRouter, Groq, LM Studio, Ollama), claude.ts
├── rag/          cards.ts: one text "card" per endpoint · search.ts: find the right cards · setup.ts: npm run setup
├── chatbot/      rag.ts: answers only from the cards · ask.ts, chat.ts, check.ts: the npm commands
├── mcp/          server.ts: the cards as a tool for Copilot, Claude Code, Cursor
├── test-agent/   agent.ts: writes and runs scenarios · steps-catalog.ts: the step list it (and npm run steps) uses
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
| `claude` | Anthropic Claude | Sign in once with `ant auth login`, or set `AI_API_KEY`. Claude has no search model: also set `EMBED_PROVIDER`. |

Searching the cards needs an embedding model. By default it's the same provider. `EMBED_PROVIDER=none` uses plain
keyword search, with no AI at all. If you change it, run `npm run setup` again.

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

```bash
npm run agent -- "GET /pet/findByTags" "DELETE /pet/{petId}"
```

It gets the cards for those endpoints, reads the step list, the schema files and the features in that area, writes one new
feature, runs it, reads the failures and fixes its own mistakes, in a loop of at most 30 steps.
**Schema first:** the first scenario of every feature it writes is a `@schema` check against a file in `schemas/`.

What it may do **alone**: list the steps, list and read files, run a feature, send GET requests.
What it must **ask you** first (you answer `y`, `n`, or `n` and a reason):

- writing a file: you see the whole new file, or only the changed lines, before you answer
- sending any request that changes data (POST, PUT, DELETE …)

What it may **never** do: write in `src/`, `steps/common/`, `schemas/` (the contract), the config files or `.env`; replace a file it hasn't read;
touch anything outside this folder. In CI, or with no terminal, there's nobody to say yes, so it doesn't start.

At the end the **code** (not the AI) prints what really happened: the files saved, every test run and its result,
the requests sent, and what you allowed and refused. Read that, not only the AI's own report.

## The triage note

```bash
npm run triage
```

After a run with failures, it reads `reports/results.json`, the failing scenarios, the cards and `bugs.md`, and
writes a short note for each failure: is the expectation on the card, is the test data right, which one request to
send by hand, and a verdict ("probably our test", "probably the API" or "can't tell"). It has no tools: it can't
change code, re-run tests or file bugs. Everything from the run is marked as data, not instructions, so text in a
failure message can't steer it. The pipeline runs it only when tests fail.
