// ONE way to read test data, whatever the file type:
//   getRows("users.xlsx", "create")     every row of a sheet
//   getRow("users.xlsx", "create", "USR-01")   the row whose "case" column is USR-01
// Files live in test-data/. The first row holds the column names. The "case" column names each row (a test case ID);
// it says which row to use and isn't sent anywhere. Every other column is test data.
//   .xlsx  one sheet per group of cases
//   .csv   one file per group (no sheets)
//   .json  a list of objects, or { "sheetName": [ ...objects ] }
// An empty cell leaves the field out. Column names can build nested data:
//   "category.name" -> { category: { name } }     "photoUrls[0]" -> { photoUrls: [ ... ] }     "tags[0].name" -> { tags: [{ name }] }
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { settings } from "../../framework.config.ts";
import { readExcel } from "./excel.ts";
import { readCsv } from "./csv.ts";

export type Row = Record<string, any>;

function rowsFromTable(table: unknown[][], file: string): Row[] {
  const [header, ...lines] = table;
  if (!header) throw new Error(`${file} is empty.`);
  const names = header.map((h) => String(h ?? "").trim());
  return lines.map((cells) => {
    const row: Row = {};
    names.forEach((name, i) => {
      const value = cells[i];
      if (!name || value === null || value === undefined || value === "") return;
      setPath(row, name, typeof value === "string" ? value.trim() : value);
    });
    return row;
  });
}

// "category.name" -> row.category.name, "tags[0].name" -> row.tags[0].name
function setPath(row: Row, path: string, value: unknown) {
  const keys = (path.match(/[^.[\]]+|\[\d+\]/g) ?? []).map((k) => (k.startsWith("[") ? Number(k.slice(1, -1)) : k));
  let node: any = row;
  keys.slice(0, -1).forEach((key, i) => {
    node = node[key] ??= typeof keys[i + 1] === "number" ? [] : {};
  });
  node[keys.at(-1)!] = value;
}

export async function getRows(file: string, sheet?: string): Promise<Row[]> {
  const path = join(settings.dataDir, file);
  if (!existsSync(path)) throw new Error(`No test data file ${path}.`);
  const type = extname(file).toLowerCase();

  if (type === ".xlsx") return rowsFromTable(await readExcel(path, sheet), file);
  if (type === ".csv") return rowsFromTable(readCsv(path), file);
  if (type === ".json") {
    const data = JSON.parse(readFileSync(path, "utf8"));
    const rows = Array.isArray(data) ? data : data[sheet ?? ""];
    if (!Array.isArray(rows)) throw new Error(`No list called "${sheet}" in ${file}.`);
    return rows;
  }
  throw new Error(`${file}: only .xlsx, .csv and .json test data files are supported.`);
}

export async function getRow(file: string, sheet: string | undefined, id: string): Promise<Row> {
  const rows = await getRows(file, sheet);
  const row = rows.find((r) => String(r.case ?? "") === id);
  if (!row) throw new Error(`No row with case "${id}" in ${file}${sheet ? `, sheet "${sheet}"` : ""}. Cases found: ${rows.map((r) => r.case).join(", ")}`);
  const { case: _case, ...data } = row;
  return data;
}
