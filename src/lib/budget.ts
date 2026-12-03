import type { Transaction } from "@/lib/types";
import { isInvestment } from "@/lib/classify";
import { matchesAny } from "@/lib/text";
import { monthKey, monthRange, weekLabel, weekOfMonth, weeksInMonth } from "@/lib/dates";

/**
 * The household view: what came in as pay, what went out as spending, by segment.
 *
 * It reads the same rows as the rest of Pulse with a stricter idea of income.
 * Investments stay out entirely, in both directions. Only entradas in an income
 * segment (salário, by default) count as ganho. Every other entrada is money coming
 * back — an estorno, a reembolso, a friend paying their share of the pizza — and it
 * is netted against spending in its own segment. Counting it as income would grow
 * ganho and gasto by the same amount and hide what the month actually cost.
 */

export type Role = "income" | "spend" | "offset";

/** How a row enters the budget, or null when it stays out (investments). */
export function budgetRole(tx: Transaction, incomeSegments: readonly string[]): Role | null {
  if (isInvestment(tx.bucket)) return null;
  if (tx.flow === "out") return "spend";
  return matchesAny(tx.segment, incomeSegments) ? "income" : "offset";
}

export interface SegmentLine {
  name: string;
  /** What was spent in the segment. */
  gross: number;
  /** What came back into it: estornos, reembolsos, devoluções. */
  offsets: number;
  /** gross − offsets. Can go below zero when more came back than went out. */
  net: number;
  count: number;
}

export interface Period {
  key: string;
  label: string;
  /** Salário (or whatever the income segments are). */
  income: number;
  /** Spending before offsets. */
  gross: number;
  offsets: number;
  /** gross − offsets: the month's real spending. */
  expense: number;
  /** income − expense. */
  balance: number;
  /** Net spending per segment, biggest first. Income segments are not listed. */
  segments: SegmentLine[];
  count: number;
}

function emptyPeriod(key: string, label: string): Period {
  return { key, label, income: 0, gross: 0, offsets: 0, expense: 0, balance: 0, segments: [], count: 0 };
}

/** Folds rows into periods. `keyOf` returns null for rows outside every period. */
function collect(
  transactions: Transaction[],
  incomeSegments: readonly string[],
  periods: Period[],
  keyOf: (tx: Transaction) => string | null,
): Period[] {
  const byKey = new Map(periods.map((p) => [p.key, p]));
  const lines = new Map<string, Map<string, SegmentLine>>();

  for (const tx of transactions) {
    const role = budgetRole(tx, incomeSegments);
    if (!role) continue;
    const key = keyOf(tx);
    const period = key ? byKey.get(key) : undefined;
    if (!period) continue;

    period.count++;
    if (role === "income") {
      period.income += tx.amount;
      continue;
    }

    let segs = lines.get(period.key);
    if (!segs) lines.set(period.key, (segs = new Map()));
    const line = segs.get(tx.segment) ?? { name: tx.segment, gross: 0, offsets: 0, net: 0, count: 0 };
    if (role === "spend") line.gross += tx.amount;
    else line.offsets += tx.amount;
    line.count++;
    segs.set(tx.segment, line);
  }

  for (const period of periods) {
    const segs = [...(lines.get(period.key)?.values() ?? [])];
    for (const line of segs) line.net = line.gross - line.offsets;
    period.segments = segs.sort((a, b) => b.net - a.net);
    period.gross = segs.reduce((sum, l) => sum + l.gross, 0);
    period.offsets = segs.reduce((sum, l) => sum + l.offsets, 0);
    period.expense = period.gross - period.offsets;
    period.balance = period.income - period.expense;
  }
  return periods;
}

/**
 * One period per month, by payment date, every month from the first row to the
 * last — future months included, since installments are booked ahead.
 */
export function monthlyBudget(transactions: Transaction[], incomeSegments: readonly string[]): Period[] {
  const keys = transactions
    .filter((tx) => budgetRole(tx, incomeSegments))
    .map((tx) => monthKey(tx.date))
    .sort();
  if (keys.length === 0) return [];
  const periods = monthRange(keys[0], keys[keys.length - 1]).map((key) => emptyPeriod(key, key));
  return collect(transactions, incomeSegments, periods, (tx) => monthKey(tx.date));
}

/** Months that have purchases, newest first — the weekly view's month picker. */
export function purchaseMonths(transactions: Transaction[], incomeSegments: readonly string[]): string[] {
  const set = new Set<string>();
  for (const tx of transactions) {
    if (budgetRole(tx, incomeSegments)) set.add(monthKey(tx.purchaseDate));
  }
  return [...set].sort().reverse();
}

/**
 * The weeks of one month, by purchase date. Weeks start on Monday and are cut at
 * the month's edges, so the weeks of a month always add up to that month.
 */
export function weeklyBudget(
  transactions: Transaction[],
  incomeSegments: readonly string[],
  key: string,
): Period[] {
  const periods = Array.from({ length: weeksInMonth(key) }, (_, i) =>
    emptyPeriod(String(i + 1), weekLabel(key, i + 1)),
  );
  return collect(transactions, incomeSegments, periods, (tx) =>
    monthKey(tx.purchaseDate) === key ? String(weekOfMonth(tx.purchaseDate)) : null,
  );
}

/** Purchase-date totals for one whole month — the sum of its weeks. */
export function purchaseMonthTotals(
  transactions: Transaction[],
  incomeSegments: readonly string[],
  key: string,
): Period {
  return collect(transactions, incomeSegments, [emptyPeriod(key, key)], (tx) =>
    monthKey(tx.purchaseDate) === key ? key : null,
  )[0];
}

/** Every segment that appears across the periods, ordered by total net spending. */
export function segmentOrder(periods: Period[]): string[] {
  const totals = new Map<string, number>();
  for (const p of periods) {
    for (const line of p.segments) totals.set(line.name, (totals.get(line.name) ?? 0) + line.net);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/* --------------------------------------------------------------- planning */

/** Half of every salário is set aside to save or invest before it is spent. */
export const SAVE_SHARE = 0.5;

export interface PlanMonth extends Period {
  /**
   * The salário that pays for this month: the one received in the month before.
   * A salário lands during (or at the end of) its month, so it is not there when
   * that month's bills start; it funds the next one. `income` keeps the salário
   * received in this month itself, which funds the month after.
   */
  funding: number;
  /** Month key (yyyy-mm) the funding was received in. */
  fundedBy: string;
  /** funding × SAVE_SHARE: put away, never available for spending. */
  saved: number;
  /** What is left to live on: funding − saved. */
  available: number;
  /**
   * available − expense. Positive goes into the sobra; negative is what the month
   * had to take out of it.
   */
  result: number;
  /**
   * The month is still running (it is `until`, the current month): more spending
   * can still land, so its result is provisional.
   */
  open: boolean;
  /** The sobra after this month, accumulated from the first planned month. */
  sobra: number;
}

/**
 * The planning ledger, oldest first, up to and including `until`. Months after it
 * hold only installments booked ahead and would read as deficits that have not
 * happened.
 *
 * `months` must be contiguous (as monthlyBudget returns them), so the entry before
 * each month is the calendar month before it. The ledger starts with the month
 * after the first salário: before that the sheet holds only investments, and the
 * months they sit in were paid by money the sheet never recorded.
 */
export function planMonths(months: Period[], until: string): PlanMonth[] {
  let sobra = 0;
  const out: PlanMonth[] = [];
  const firstPaid = months.findIndex((m) => m.income > 0);
  if (firstPaid < 0) return out;
  for (let i = firstPaid + 1; i < months.length; i++) {
    const m = months[i];
    if (m.key > until) break;
    const previous = months[i - 1];
    const funding = previous.income;
    const saved = funding * SAVE_SHARE;
    const available = funding - saved;
    const result = available - m.expense;
    sobra += result;
    out.push({
      ...m,
      funding,
      fundedBy: previous.key,
      saved,
      available,
      result,
      sobra,
      open: m.key === until,
    });
  }
  return out;
}
