// Read, write or remove one value in a JSON body with a short path, the way testers write it in a step:
//   "name"            -> body.name
//   "category.name"   -> body.category.name
//   "tags[0].name"    -> body.tags[0].name
//   "[0].id"          -> the id of the first item of a list
//   "length"          -> how many items a list has
//   "$"               -> the whole body

// "tags[0].name" -> ["tags", 0, "name"]
function keysOf(path: string): (string | number)[] {
  const parts = path.replace(/^\$\.?/, "").match(/[^.[\]]+|\[\d+\]/g) ?? [];
  return parts.map((p) => (p.startsWith("[") ? Number(p.slice(1, -1)) : p));
}

export function valueAt(body: unknown, path: string): unknown {
  if (path === "$" || path === "") return body;
  let value: any = body;
  for (const key of keysOf(path)) {
    if (value === undefined || value === null) return undefined;
    value = value[key];
  }
  return value;
}

// Set a value, making the objects and lists on the way if they're missing:
//   setValueAt(body, "category.name", "Dogs")    setValueAt(body, "tags[0].name", "friendly")
export function setValueAt(body: Record<string, any>, path: string, value: unknown): void {
  const keys = keysOf(path);
  if (keys.length === 0) throw new Error(`"${path}" is not a field path.`);
  let node: any = body;
  keys.slice(0, -1).forEach((key, i) => {
    node = node[key] ??= typeof keys[i + 1] === "number" ? [] : {};
  });
  node[keys.at(-1)!] = value;
}

// Remove a field (or a list item), so the request is sent without it.
export function removeValueAt(body: unknown, path: string): void {
  const keys = keysOf(path);
  const parent: any = valueAt(body, keys.slice(0, -1).map((k) => (typeof k === "number" ? `[${k}]` : k)).join("."));
  const last = keys.at(-1)!;
  if (parent === undefined || parent === null) return;
  if (Array.isArray(parent) && typeof last === "number") parent.splice(last, 1);
  else delete parent[last];
}

// How a value looks in a step: numbers and text as they are, everything else as JSON.
export function asText(value: unknown): string {
  if (value === undefined) return "(missing)";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  return JSON.stringify(value);
}
