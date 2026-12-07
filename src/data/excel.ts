// Read one sheet of an .xlsx file as a table: a list of rows, each a list of cells (empty cells are null).
import { readSheet } from "read-excel-file/node";

export async function readExcel(file: string, sheet?: string): Promise<unknown[][]> {
  try {
    return (await readSheet(file, sheet ?? 1)) as unknown[][];
  } catch (error: any) {
    if (error?.name === "SheetNotFoundError" || /sheet/i.test(error?.message ?? "")) {
      throw new Error(`No sheet called "${sheet}" in ${file}.`);
    }
    throw error;
  }
}
