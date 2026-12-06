// Read one value out of a JSON body with a short path, the way testers write it in a step:
//   "name"            -> body.name
//   "category.name"   -> body.category.name
//   "tags[0].name"    -> body.tags[0].name
//   "[0].id"          -> the id of the first item of a list
//   "length"          -> how many items a list has
//   "$"               -> the whole body

export function valueAt(body: unknown, path: string): unknown {
  if (path === "$" || path === "") return body;
  const parts = path.replace(/^\$\.?/, "").match(/[^.[\]]+|\[\d+\]/g) ?? [];
  let value: any = body;
  for (const part of parts) {
    if (value === undefined || value === null) return undefined;
    value = part.startsWith("[") ? value[Number(part.slice(1, -1))] : value[part];
  }
  return value;
}

// How a value looks in a step: numbers and text as they are, everything else as JSON.
export function asText(value: unknown): string {
  if (value === undefined) return "(missing)";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  return JSON.stringify(value);
}
