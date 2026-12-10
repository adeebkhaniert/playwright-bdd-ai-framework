// The cards for THIS project: your Swagger file, plus the names of your stored schema files (schemas/)
// and your team's notes (api-notes.json). Every AI helper uses this, so they all read the same cards.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, settings } from "../../framework.config.ts";
import { loadSpec, type Spec } from "../../src/utils/swagger.ts";
import { makeCards, type Card, type Note } from "./cards.ts";

export const NOTES_FILE = join(ROOT, "api-notes.json");

export function schemaFiles(): string[] {
  const dir = join(ROOT, "schemas");
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".schema.json")) : [];
}

// api-notes.json: { "POST /carts/{id}": [{ "date": "2026-12-09", "note": "Needs the header X-Store: ..." }] }
export function readNotes(): Record<string, Note[]> {
  return existsSync(NOTES_FILE) ? JSON.parse(readFileSync(NOTES_FILE, "utf8")) : {};
}

export function addNote(endpoint: string, note: string, date: string): void {
  const notes = readNotes();
  (notes[endpoint] ??= []).push({ date, note });
  writeFileSync(NOTES_FILE, JSON.stringify(notes, null, 2) + "\n");
}

export async function projectSpec(): Promise<Spec> {
  return loadSpec(settings.spec, settings.specHeader);
}

export function projectCards(spec: Spec): Card[] {
  return makeCards(spec, { schemaFiles: schemaFiles(), notes: readNotes() });
}
