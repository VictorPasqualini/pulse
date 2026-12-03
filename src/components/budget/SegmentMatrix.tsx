import Link from "next/link";
import type { Period } from "@/lib/budget";
import { segmentOrder } from "@/lib/budget";
import { brlRound } from "@/lib/money";

/**
 * Segments down, periods across: the whole history in one grid.
 *
 * Each cell is tinted by its share of the busiest cell, so the eye finds the
 * expensive month of a segment without reading every number. The tint is a wash of
 * the spending hue under ordinary ink, never a dark fill, so the figures stay
 * legible in both themes. Ganho sits above the segments and saldo below the total,
 * which makes every column read as a small income statement.
 */
export function SegmentMatrix({
  periods,
  emphasis,
  linkMonths = false,
}: {
  periods: Period[];
  /** Key of the column to highlight. */
  emphasis?: string;
  /** Period keys are months (yyyy-mm): link each cell to its lançamentos. */
  linkMonths?: boolean;
}) {
  const names = segmentOrder(periods);
  const cell = (p: Period, name: string) => p.segments.find((s) => s.name === name)?.net ?? 0;
  const peak = Math.max(1, ...periods.flatMap((p) => p.segments.map((s) => s.net)));

  const head = "sticky left-0 z-10 bg-surface-1 px-3 py-2 text-left";
  const col = (p: Period) =>
    `tnum whitespace-nowrap px-3 py-2 text-right ${p.key === emphasis ? "bg-surface-2" : ""}`;

  return (
    <div className="overflow-x-auto pb-3">
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="text-[11.5px] text-ink-3">
            <th className={`${head} font-medium`}>Segmento</th>
            {periods.map((p) => (
              <th
                key={p.key}
                className={`whitespace-nowrap px-3 py-2 text-right font-medium ${p.key === emphasis ? "bg-surface-2 text-ink" : ""}`}
              >
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-hairline">
            <th className={`${head} font-medium text-ink`}>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 rounded-[2px] bg-[var(--flow-in)]" />
                Ganho
              </span>
            </th>
            {periods.map((p) => (
              <td key={p.key} className={`${col(p)} font-medium text-ink`}>
                {p.income ? brlRound(p.income) : "—"}
              </td>
            ))}
          </tr>

          {names.map((name) => (
            <tr key={name} className="border-t border-hairline">
              <th className={`${head} max-w-[11rem] truncate font-normal text-ink-2`}>{name}</th>
              {periods.map((p) => {
                const value = cell(p, name);
                const tint = value > 0 ? Math.round(6 + (value / peak) * 30) : 0;
                const text = value === 0 ? "—" : brlRound(value);
                return (
                  <td
                    key={p.key}
                    className={`${col(p)} ${value < 0 ? "text-good" : value === 0 ? "text-ink-3" : "text-ink"}`}
                    style={
                      tint
                        ? { background: `color-mix(in oklab, var(--flow-out) ${tint}%, transparent)` }
                        : undefined
                    }
                  >
                    {linkMonths && value !== 0 ? (
                      <Link
                        href={{ pathname: "/lancamentos", query: { mes: p.key, segmento: name } }}
                        className="hover:underline"
                      >
                        {text}
                      </Link>
                    ) : (
                      text
                    )}
                  </td>
                );
              })}
            </tr>
          ))}

          <tr className="border-t-2 border-hairline-strong">
            <th className={`${head} font-medium text-ink`}>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 rounded-[2px] bg-[var(--flow-out)]" />
                Gasto total
              </span>
            </th>
            {periods.map((p) => (
              <td key={p.key} className={`${col(p)} font-medium text-ink`}>
                {p.expense ? brlRound(p.expense) : "—"}
              </td>
            ))}
          </tr>
          <tr className="border-t border-hairline">
            <th className={`${head} font-semibold text-ink`}>Saldo</th>
            {periods.map((p) => (
              <td
                key={p.key}
                className={`${col(p)} font-semibold ${p.balance < 0 ? "text-bad" : "text-good"}`}
              >
                {p.income || p.expense ? brlRound(p.balance) : "—"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
