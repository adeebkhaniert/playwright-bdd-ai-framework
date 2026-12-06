// Everything a scenario creates on the server is deleted afterwards, even when the scenario fails.
// Clients register a delete as soon as they create something; the fixture runs them all at the end, newest first.
import type { TestInfo } from "@playwright/test";

type Task = { label: string; run: () => Promise<unknown> };

export class Cleanup {
  private tasks: Task[] = [];

  add(label: string, run: () => Promise<unknown>): void {
    this.tasks.push({ label, run });
  }

  // A failed cleanup must not hide the scenario's own result, so it's written to the report, not thrown.
  async runAll(testInfo: TestInfo): Promise<void> {
    for (const task of this.tasks.reverse()) {
      try {
        await task.run();
      } catch (error: any) {
        testInfo.annotations.push({ type: "cleanup failed", description: `${task.label}: ${error.message}` });
      }
    }
    this.tasks = [];
  }
}
