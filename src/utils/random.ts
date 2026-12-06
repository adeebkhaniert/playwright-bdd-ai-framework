// Unique test data. Shared test servers are used by many people at once (and our own tests run in parallel),
// so every test makes its own data with its own random ID or name: no clashes, no "someone deleted my pet".

// A random 10-digit number, e.g. for a pet ID.
export function randomId(): number {
  return 1_000_000_000 + Math.floor(Math.random() * 9_000_000_000);
}

// A random whole number from min to max (both included).
export function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// A short unique name, e.g. "qa_m3k9x2_4821", for user names and other text IDs.
export function uniqueName(prefix = "qa"): string {
  return `${prefix}_${Date.now().toString(36)}_${randomInt(1000, 9999)}`;
}
