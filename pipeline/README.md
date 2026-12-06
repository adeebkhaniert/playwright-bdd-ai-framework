# pipeline/

What runs after the tests in CI. The workflow itself is in `.github/workflows/tests.yml` (GitHub needs it there).

| File | What it does |
|---|---|
| `summary.ts` | `npm run summary`: reads `reports/results.json` and writes the summary table (passed, failed, known bugs, flaky, skipped) and the list of failed scenarios. In GitHub Actions it goes on the run page. No AI, no key. |

The AI triage note is in `agents/triage/` with the other AI helpers; the pipeline runs it after a failed run.
How to set it up, on GitHub or another CI tool: [docs/run-in-ci.md](../docs/run-in-ci.md).
