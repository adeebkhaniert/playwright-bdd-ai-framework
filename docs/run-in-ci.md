# Run it in CI

## GitHub Actions

`.github/workflows/tests.yml` is ready. It runs on every push to `main`, every pull request, every night at 02:30 UTC,
and by hand (the "Run workflow" button).

1. Push this folder to a GitHub repository.
2. Optional: add the secret `AI_API_KEY` (Settings → Secrets and variables → Actions) for the AI triage note.
   If your API needs a login, add `API_AUTH_HEADER` as a secret too and uncomment its line in the workflow.
3. Set `ENV` at the top of the workflow to your environment file (it holds the base URL and the Swagger file).

What each run gives you:

| Step | When | What you get |
|---|---|---|
| `npm test` | always | the test run |
| Test summary | always | a table on the run page: passed, failed, known bugs, flaky, skipped, and the failed scenarios |
| Keep the reports | always | `reports/` as a downloadable artifact: the HTML report, the Cucumber report, the JSON results |
| AI triage note | only when tests failed | the note on the run page. No secret, no note: the step says so and passes |

The workflow may only read the code (`permissions: contents: read`), stops after 15 minutes, and gives the AI only its
key. Retries: 1 in CI (in `playwright.config.ts`), so a scenario that fails and then passes shows as flaky.

## Other CI tools (Azure DevOps, GitLab, Jenkins)

The commands are the same on any machine with Node.js 22.18 or newer:

```bash
npm ci
npm test
npm run summary          # always, even after a failure
npm run triage           # only after a failure, with AI_PROVIDER and AI_API_KEY set
```

Set `CI=true` (most CI tools do). Keep `reports/` as the run's artifact. Put keys in the tool's secret store, never in a file.
