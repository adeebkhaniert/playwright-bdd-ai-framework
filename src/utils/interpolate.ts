// Fill in {placeholders} in step text, request bodies and test data:
//   {petId}       a value saved earlier in the scenario ("I save the response field "id" as "petId"")
//   {pet.id}      a field of a saved object
//   {random}      a new unique name, e.g. qa_m3k9x2_4821
//   {randomId}    a new random 10-digit number
//   {today}       today's date, e.g. 2026-12-07
// A placeholder is a name in braces with no spaces or quotes, so JSON like {"name": "Rex"} is left alone.
import { randomId, uniqueName } from "./random.ts";
import { valueAt, asText } from "./json-path.ts";

const PLACEHOLDER = /\{([A-Za-z_][\w.[\]]*)\}/g;

const builtIns: Record<string, () => unknown> = {
  random: () => uniqueName(),
  randomId: () => randomId(),
  today: () => new Date().toISOString().slice(0, 10),
};

function lookup(name: string, values: Record<string, unknown>): unknown {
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
  const whole = text.match(/^\{([A-Za-z_][\w.[\]]*)\}$/);
  return whole ? lookup(whole[1], values) : interpolate(text, values);
}
