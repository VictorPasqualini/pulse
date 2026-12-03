import type { Earning } from "@/lib/types";
import type { Workbook } from "@/lib/xlsx/reader";
import { parseDate } from "@/lib/dates";
import { fold } from "@/lib/text";

/**
 * Where the money earned from work is kept: one sheet per kind of contract.
 *
 * Each sheet is its own small table with the amount actually received in one
 * column and the payment date in another; the summary blocks to the right of it
 * (totals, tax rates) are ignored because only these two columns are read. The
 * amount is the net one, the same figure each sheet already halves in its own
 * "metade" column.
 */
export const EARNING_SHEETS: { sheet: string; label: string; amount: string; date: string }[] = [
  { sheet: "clt", label: "CLT", amount: "valor com desconto", date: "data" },
  { sheet: "mei", label: "MEI", amount: "valor sobra", date: "data" },
  { sheet: "me", label: "ME", amount: "valor sobra", date: "data" },
];

export function readEarnings(workbook: Workbook): { earnings: Earning[]; missing: string[] } {
  const earnings: Earning[] = [];
  const missing: string[] = [];
  const names = new Map(workbook.sheetNames.map((name) => [fold(name), name]));

  for (const spec of EARNING_SHEETS) {
    const name = names.get(spec.sheet);
    if (!name) {
      missing.push(spec.label);
      continue;
    }
    const rows = workbook.sheet(name);
    const header = (rows[0] ?? []).map(fold);
    const amountAt = header.indexOf(spec.amount);
    const dateAt = header.indexOf(spec.date);
    if (amountAt < 0 || dateAt < 0) {
      missing.push(spec.label);
      continue;
    }

    rows.slice(1).forEach((row, index) => {
      const amount = row[amountAt];
      const date = parseDate(row[dateAt]);
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || !date) return;
      // Row numbers are 1-based and count the header, like the spreadsheet's own.
      earnings.push({ date, amount, source: spec.label, sheet: name, row: index + 2 });
    });
  }

  earnings.sort((a, b) => a.date.localeCompare(b.date));
  return { earnings, missing };
}
