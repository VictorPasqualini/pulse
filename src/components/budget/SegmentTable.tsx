import Link from "next/link";
import type { SegmentLine } from "@/lib/budget";
import { brl, pct } from "@/lib/money";
import { flow } from "@/lib/palette";
import { Empty } from "@/components/ui/primitives";

/**
 * One period's spending, by segment: what went out, what came back, what it cost.
 *
 * The "voltou" column is the reason this is a table and not a bar list. An estorno
 * or a reembolso lowers its segment, and showing the gross next to the net keeps
 * that subtraction visible instead of silently shrinking a bar.
 *
 * `base` is what the share column is measured against: the period's total spending
 * by default, the money available for spending on the planning screen.
 */
export function SegmentTable({
  segments,
  base,
  baseLabel = "do gasto",
  month,
  emptyLabel = "Nenhum gasto no período.",
}: {
  segments: SegmentLine[];
  base: number;
  baseLabel?: string;
  /** When set, each row links to the matching lançamentos. */
  month?: string;
  emptyLabel?: string;
}) {
  if (segments.length === 0) return <Empty title={emptyLabel} />;

  const peak = Math.max(...segments.map((s) => Math.abs(s.net)), 1);
  const anyOffsets = segments.some((s) => s.offsets > 0);

  return (
    <div className="overflow-x-auto px-2 pb-3">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="text-left text-[11.5px] text-ink-3">
            <th className="px-3 py-1.5 font-medium">Segmento</th>
            <th className="hidden w-[28%] px-3 py-1.5 font-medium md:table-cell" aria-hidden />
            {anyOffsets && (
              <>
                <th className="hidden px-3 py-1.5 text-right font-medium sm:table-cell">Gasto</th>
                <th className="hidden px-3 py-1.5 text-right font-medium sm:table-cell">Voltou</th>
              </>
            )}
            <th className="px-3 py-1.5 text-right font-medium">Líquido</th>
            <th className="px-3 py-1.5 text-right font-medium" title={`Parte ${baseLabel}`}>
              %
            </th>
          </tr>
        </thead>
        <tbody>
          {segments.map((s) => {
            const name = month ? (
              <Link
                href={{ pathname: "/lancamentos", query: { mes: month, segmento: s.name } }}
                className="text-ink-2 hover:text-ink hover:underline"
              >
                {s.name}
              </Link>
            ) : (
              <span className="text-ink-2">{s.name}</span>
            );

            return (
              <tr key={s.name} className="border-t border-hairline">
                <td className="max-w-[12rem] truncate px-3 py-2">{name}</td>
                <td className="hidden px-3 py-2 md:table-cell">
                  <span className="relative block h-2.5">
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 rounded-r-[4px]"
                      style={{
                        width: `${Math.max(1.5, (Math.abs(s.net) / peak) * 100)}%`,
                        background: s.net >= 0 ? flow.out : flow.in,
                      }}
                    />
                  </span>
                </td>
                {anyOffsets && (
                  <>
                    <td className="tnum hidden px-3 py-2 text-right text-ink-3 sm:table-cell">{brl(s.gross)}</td>
                    <td className="tnum hidden px-3 py-2 text-right text-ink-3 sm:table-cell">
                      {s.offsets > 0 ? `−${brl(s.offsets)}` : "—"}
                    </td>
                  </>
                )}
                <td className={`tnum px-3 py-2 text-right font-medium ${s.net < 0 ? "text-good" : "text-ink"}`}>
                  {brl(s.net)}
                </td>
                <td className="tnum px-3 py-2 text-right text-ink-3">
                  {base > 0 ? pct(s.net / base, 0) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
