// Read a .csv file as a table: a list of rows, each a list of cells (empty cells are null).
// Handles quoted cells with commas, quotes ("") and line breaks inside them, as Excel saves them.
import { readFileSync } from "node:fs";

export function readCsv(file: string): unknown[][] {
  const text = readFileSync(file, "utf8").replace(/^﻿/, "");   // Excel adds a BOM at the start of UTF-8 files
  const rows: unknown[][] = [];
  let row: unknown[] = [], cell = "", quoted = false, wasQuoted = false;

  const endCell = () => { row.push(cell === "" && !wasQuoted ? null : cell); cell = ""; wasQuoted = false; };
  const endRow = () => { endCell(); if (row.some((c) => c !== null)) rows.push(row); row = []; };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') { quoted = true; wasQuoted = true; }
    else if (ch === ",") endCell();
    else if (ch === "\n") endRow();
    else if (ch !== "\r") cell += ch;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
}
