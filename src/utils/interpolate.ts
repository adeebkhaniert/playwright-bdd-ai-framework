// Fill in {placeholders} in step text, request bodies and test data:
//   {petId}       a value saved earlier in the scenario ("I save the response field "id" as "petId"")
//   {pet.id}      a field of a saved object
//   {random}      a new unique name, e.g. qa_m3k9x2_4821
//   {randomId}    a new random 10-digit number
//   {randomInt:11:999}  a new random whole number from 11 to 999 (for IDs that must be in a range)
//   {today}       today's date, e.g. 2026-12-07
//   {env:ADMIN_PASSWORD}  a value from your .env file: passwords and tokens never go in a test file
// A placeholder is a name in braces with no spaces or quotes, so JSON like {"name": "Rex"} is left alone.
import { randomId, randomInt, uniqueName } from "./random.ts";
import { valueAt, asText } from "./json-path.ts";

const NAME = String.raw`env:[A-Za-z_]\w*|[A-Za-z_][\w.[\]]*(?::-?\d+)*`;     // petId, pet.tags[0].name, randomInt:11:999, env:API_TOKEN
const PLACEHOLDER = new RegExp(`\\{(${NAME})\\}`, "g");

const builtIns: Record<string, () => unknown> = {
  random: () => uniqueName(),
  randomId: () => randomId(),
  today: () => new Date().toISOString().slice(0, 10),
};

function lookup(name: string, values: Record<string, unknown>): unknown {
  if (name.startsWith("env:")) {
    const value = process.env[name.slice(4)];
    if (value === undefined || value === "") throw new Error(`${name.slice(4)} is not set. Add it to your .env file (or your CI secrets): ${name.slice(4)}=...`);
    return value;
  }
  const range = name.match(/^randomInt:(-?\d+):(-?\d+)$/);
  if (range) return randomInt(Number(range[1]), Number(range[2]));
  const [root] = name.split(/[.[]/);
  if (root in values) return valueAt(values[root], name.slice(root.length));
  if (name in builtIns) return builtIns[name]();
  throw new Error(`No saved value called "${root}". Save it first, e.g. And I save the response field "id" as "${root}"`);
}

// In text, every placeholder becomes text: "/pet/{petId}" -> "/pet/1234567890"
export function interpolate(text: string, values: Record<string, unknown>): string {
  return text.replace(PLACEHOLDER, (_, name: string) => asText(lookup(name, values)));
}

// In test data, a cell that is ONLY a placeholder keeps the value's type: "{randomId}" -> the number 1234567890,
// so a JSON body gets a number, not the text "1234567890".
export function interpolateValue(text: string, values: Record<string, unknown>): unknown {
  const whole = text.match(new RegExp(`^\\{(${NAME})\\}$`));
  return whole ? lookup(whole[1], values) : interpolate(text, values);
}

// A value written in a step or a table cell, for a JSON body: placeholders are filled in, then
// numbers, true, false, null, lists and objects become real JSON values; anything else stays text.
//   "5" -> 5   "true" -> true   "{petId}" -> 1234567890   "Rex" -> "Rex"   "\"5\"" -> the text "5"
export function typedValue(text: string, values: Record<string, unknown>): unknown {
  const filled = interpolateValue(text, values);
  if (typeof filled !== "string") return filled;
  const trimmed = filled.trim();
  if (/^(-?\d+(\.\d+)?|true|false|null)$/.test(trimmed) || /^[[{"]/.test(trimmed)) {
    try { return JSON.parse(trimmed); } catch { /* not JSON after all: keep the text */ }
  }
  return filled;
}
