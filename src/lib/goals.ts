import type { Earning, SavingsBox, Transaction } from "@/lib/types";
import { isInvestment } from "@/lib/classify";
import { fold, matchesAny } from "@/lib/text";
import { SAVE_SHARE } from "@/lib/budget";

/**
 * The saving goal: half of everything received for work should be put away.
 *
 * "Received" is read from the earnings sheets (CLT, MEI, ME), net of discounts and
 * taxes. "Put away" is a position, not a flow: what is invested in renda fixa right
 * now plus what sits in the cofrinhos. Money that is invested is money that is kept.
 *
 * The renda fixa position comes from the ledger, per application: what went in
 * minus what came back out, floored at zero. A redeemed application returns its
 * principal plus yield, so without the floor its yield would be subtracted from the
 * others. FIIs, ações and cripto are left out on purpose: they were not bought with
 * the saved half. The cofrinhos are typed in by hand, since no sheet records them.
 */

export const GOAL_SHARE = SAVE_SHARE;

export interface GoalYear {
  year: string;
  received: number;
  bySource: Record<string, number>;
  /** received × GOAL_SHARE. */
  goal: number;
  /** Running goal from the first year through this one. */
  goalTotal: number;
  /** Renda fixa still applied at the end of the year. */
  applied: number;
  /** Cofrinhos: only known today, so only the current year carries them. */
  boxes: number;
  /** applied + boxes. */
  saved: number;
  /** saved − goalTotal: above zero the position covered the goal so far. */
  gap: number;
  /** saved / goalTotal, null while there is no goal yet. */
  progress: number | null;
}

export interface GoalSource {
  label: string;
  received: number;
  count: number;
  first: string;
  last: string;
}

export interface FixedIncomeAsset {
  name: string;
  contributed: number;
  withdrawn: number;
  net: number;
  /** max(0, net): what is still invested. Zero once redeemed. */
  applied: number;
  first: string;
  last: string;
}

export interface GoalSummary {
  received: number;
  goal: number;
  /** Renda fixa still applied today. */
  applied: number;
  /** Sum of the cofrinhos. */
  boxes: number;
  /** applied + boxes. */
  saved: number;
  /** saved − goal. */
  gap: number;
  progress: number | null;
  contributed: number;
  withdrawn: number;
  years: GoalYear[];
  sources: GoalSource[];
  assets: FixedIncomeAsset[];
  savings: SavingsBox[];
  /** Investments outside renda fixa (FII, ações, cripto): bought, not counted. */
  otherContributed: number;
}

export function goalSummary(
  earnings: Earning[],
  transactions: Transaction[],
  fixedIncomeTerms: string[],
  savings: SavingsBox[],
  currentYear: string,
): GoalSummary {
  const received = new Map<string, { total: number; bySource: Record<string, number> }>();
  const sources = new Map<string, GoalSource>();
  for (const e of earnings) {
    const key = e.date.slice(0, 4);
    const y = received.get(key) ?? { total: 0, bySource: {} };
    y.total += e.amount;
    y.bySource[e.source] = (y.bySource[e.source] ?? 0) + e.amount;
    received.set(key, y);

    const s = sources.get(e.source) ?? { label: e.source, received: 0, count: 0, first: e.date, last: e.date };
    s.received += e.amount;
    s.count += 1;
    if (e.date < s.first) s.first = e.date;
    if (e.date > s.last) s.last = e.date;
    sources.set(e.source, s);
  }

  // Signed renda fixa movements, per application and year: out (applied) adds,
  // in (redeemed) subtracts.
  const assets = new Map<string, FixedIncomeAsset>();
  const moves = new Map<string, Map<string, number>>();
  let otherContributed = 0;
  for (const tx of transactions) {
    if (!isInvestment(tx.bucket)) continue;
    if (!matchesAny(tx.description, fixedIncomeTerms)) {
      if (tx.flow === "out") otherContributed += tx.amount;
      continue;
    }
    const key = fold(tx.description);
    const a = assets.get(key) ?? {
      name: tx.description.trim(),
      contributed: 0,
      withdrawn: 0,
      net: 0,
      applied: 0,
      first: tx.date,
      last: tx.date,
    };
    if (tx.flow === "out") a.contributed += tx.amount;
    else a.withdrawn += tx.amount;
    a.net = a.contributed - a.withdrawn;
    a.applied = Math.max(0, a.net);
    if (tx.date < a.first) a.first = tx.date;
    if (tx.date > a.last) a.last = tx.date;
    assets.set(key, a);

    const byYear = moves.get(key) ?? new Map<string, number>();
    const year = tx.date.slice(0, 4);
    byYear.set(year, (byYear.get(year) ?? 0) + (tx.flow === "out" ? tx.amount : -tx.amount));
    moves.set(key, byYear);
  }

  const boxes = savings.reduce((sum, b) => sum + b.amount, 0);
  const keys = new Set<string>([...received.keys(), currentYear]);
  for (const byYear of moves.values()) for (const year of byYear.keys()) keys.add(year);
  const ordered = [...keys].filter((y) => y <= currentYear).sort();

  // Years before the first payment have no goal and say nothing about it.
  const firstPaid = ordered.findIndex((y) => (received.get(y)?.total ?? 0) > 0);
  const years: GoalYear[] = [];
  const running = new Map<string, number>();
  let goalTotal = 0;
  for (const [i, year] of ordered.entries()) {
    for (const [key, byYear] of moves) running.set(key, (running.get(key) ?? 0) + (byYear.get(year) ?? 0));
    const r = received.get(year);
    const goal = (r?.total ?? 0) * GOAL_SHARE;
    goalTotal += goal;
    if (firstPaid < 0 || i < firstPaid) continue;

    const applied = [...running.values()].reduce((sum, net) => sum + Math.max(0, net), 0);
    const yearBoxes = year === currentYear ? boxes : 0;
    const saved = applied + yearBoxes;
    years.push({
      year,
      received: r?.total ?? 0,
      bySource: r?.bySource ?? {},
      goal,
      goalTotal,
      applied,
      boxes: yearBoxes,
      saved,
      gap: saved - goalTotal,
      progress: goalTotal > 0 ? saved / goalTotal : null,
    });
  }

  const list = [...assets.values()];
  const applied = list.reduce((sum, a) => sum + a.applied, 0);
  const saved = applied + boxes;

  return {
    received: [...received.values()].reduce((sum, y) => sum + y.total, 0),
    goal: goalTotal,
    applied,
    boxes,
    saved,
    gap: saved - goalTotal,
    progress: goalTotal > 0 ? saved / goalTotal : null,
    contributed: list.reduce((sum, a) => sum + a.contributed, 0),
    withdrawn: list.reduce((sum, a) => sum + a.withdrawn, 0),
    years,
    sources: [...sources.values()].sort((a, b) => b.received - a.received),
    // Still-applied first, then the redeemed ones by size.
    assets: list.sort((a, b) => b.applied - a.applied || b.contributed - a.contributed),
    savings,
    otherContributed,
  };
}
