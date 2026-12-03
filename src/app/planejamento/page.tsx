import { loadDataset } from "@/lib/source";
import { readConfig } from "@/lib/config";
import { defaultMonth } from "@/lib/metrics";
import { SAVE_SHARE, monthlyBudget, planMonths, type PlanMonth } from "@/lib/budget";
import { brl, brlSigned, pct } from "@/lib/money";
import { monthLabel, relativeFromNow, todayISO } from "@/lib/dates";
import { flow } from "@/lib/palette";
import { PageHeader, PageShell } from "@/components/chrome/PageHeader";
import { MonthPicker, SyncButton } from "@/components/chrome/Toolbar";
import { LoadError, Unconfigured } from "@/components/chrome/DataState";
import { Card, CardHeader, Empty, Pill, StatTile } from "@/components/ui/primitives";
import { SegmentTable } from "@/components/budget/SegmentTable";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Planejamento",
  description: "O salário de um mês paga o mês seguinte: metade guardada, metade para gastar, e quanto saiu da sobra.",
};

const SHARE = pct(SAVE_SHARE, 0);

/**
 * The month as a budget. A month is paid by the salário received in the month
 * before, since that is the money in hand when it starts. Half of that salário is
 * put away and is not money for the month; the other half pays the month's
 * spending. What is left goes into the sobra, and a month that spends more than
 * its half takes the difference out of the sobra.
 */
export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const [{ mes }, result, config] = await Promise.all([searchParams, loadDataset(), readConfig()]);

  if (result.status === "unconfigured") {
    return (
      <PageShell>
        <Unconfigured />
      </PageShell>
    );
  }
  if (result.status === "error") {
    return (
      <PageShell>
        <PageHeader title="Planejamento" />
        <LoadError message={result.message} hint={result.hint} />
      </PageShell>
    );
  }

  const { transactions, fetchedAt } = result.dataset;
  const sync = <SyncButton fetchedLabel={`Lido ${relativeFromNow(fetchedAt)}`} />;
  const now = todayISO().slice(0, 7);
  const plan = planMonths(monthlyBudget(transactions, config.rules.incomeSegments), now);
  const months = plan.map((m) => m.key).reverse();

  if (plan.length === 0) {
    return (
      <PageShell>
        <PageHeader title="Planejamento" actions={sync} />
        <Card>
          <Empty title="Nenhum mês para planejar ainda." />
        </Card>
      </PageShell>
    );
  }

  const current = mes && months.includes(mes) ? mes : defaultMonth(months);
  const index = plan.findIndex((m) => m.key === current);
  const month = plan[index];
  const usage = month.available > 0 ? month.expense / month.available : null;

  return (
    <PageShell>
      <PageHeader
        title="Planejamento"
        subtitle={`O salário de um mês paga o mês seguinte: ${SHARE} vai para guardar/investir, o resto paga o mês, e o que sobra (ou falta) mexe na sobra.`}
        actions={sync}
        filters={<MonthPicker months={months} current={current} />}
      />

      <Card className="mb-5 overflow-hidden">
        {/* gap-px over a hairline background draws the dividers in both directions,
            which divide-x/-y cannot do once the tiles wrap into a 2×2 grid. */}
        <div className="grid grid-cols-1 gap-px bg-hairline sm:grid-cols-2 lg:grid-cols-4 [&>*]:bg-surface-1">
          <StatTile
            accent={flow.in}
            label={`Salário de ${monthLabel(month.fundedBy, "long").toLowerCase()}`}
            value={brl(month.funding)}
            footnote={`${brl(month.saved)} guardado (${SHARE})`}
          />
          <StatTile
            label="Disponível para gastar"
            value={brl(month.available)}
            footnote={`O outro ${SHARE} do salário`}
          />
          <StatTile
            accent={flow.out}
            label="Gasto do mês"
            value={brl(month.expense)}
            footnote={usage != null ? `${pct(usage, 0)} do disponível` : "Sem salário no mês anterior"}
          />
          <StatTile
            label={month.open ? "Resultado até agora" : month.result >= 0 ? "Foi para a sobra" : "Saiu da sobra"}
            value={month.open ? brlSigned(month.result) : brl(Math.abs(month.result))}
            delta={<Outcome month={month} />}
            footnote={`Sobra acumulada: ${brl(month.sobra)}`}
          />
        </div>
        {usage != null && <UsageBar usage={usage} />}
      </Card>

      <Card className="mb-5">
        <CardHeader
          title="Gastos do mês por segmento"
          hint={`${monthLabel(current, "long")} · % do valor disponível para gastar`}
        />
        <SegmentTable
          segments={month.segments}
          base={month.available}
          baseLabel="do disponível"
          month={current}
        />
      </Card>

      <Card>
        <CardHeader
          title="Mês a mês"
          hint={`Cada mês usa o salário do mês anterior. Sobra acumulada desde ${monthLabel(plan[0].key, "long")}, o primeiro mês com salário anterior na planilha`}
        />
        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="text-right text-[11.5px] text-ink-3">
                <th className="px-3 py-1.5 text-left font-medium">Mês</th>
                <th className="px-3 py-1.5 font-medium" >Salário do mês anterior</th>
                <th className="hidden px-3 py-1.5 font-medium sm:table-cell">Guardado</th>
                <th className="px-3 py-1.5 font-medium">Disponível</th>
                <th className="px-3 py-1.5 font-medium">Gasto</th>
                <th className="px-3 py-1.5 font-medium">Resultado</th>
                <th className="px-3 py-1.5 font-medium">Sobra</th>
                <th className="hidden px-3 py-1.5 text-left font-medium md:table-cell" />
              </tr>
            </thead>
            <tbody>
              {[...plan].reverse().map((m) => (
                <tr
                  key={m.key}
                  className={`tnum border-t border-hairline text-right ${m.key === current ? "bg-surface-2" : ""}`}
                >
                  <td className="whitespace-nowrap px-3 py-2 text-left text-ink-2">{monthLabel(m.key, "long")}</td>
                  <td className="px-3 py-2 text-ink">{brl(m.funding)}</td>
                  <td className="hidden px-3 py-2 text-ink-3 sm:table-cell">{brl(m.saved)}</td>
                  <td className="px-3 py-2 text-ink-2">{brl(m.available)}</td>
                  <td className="px-3 py-2 text-ink">{brl(m.expense)}</td>
                  <td className={`px-3 py-2 font-medium ${m.result < 0 ? "text-bad" : "text-good"}`}>
                    {m.result > 0 ? "+" : ""}
                    {brl(m.result)}
                  </td>
                  <td className={`px-3 py-2 font-medium ${m.sobra < 0 ? "text-bad" : "text-ink"}`}>
                    {brl(m.sobra)}
                  </td>
                  <td className="hidden px-3 py-2 text-left md:table-cell">
                    <Outcome month={m} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </PageShell>
  );
}

function Outcome({ month }: { month: PlanMonth }) {
  if (month.open) return <Pill tone="neutral">Em andamento</Pill>;
  if (month.result >= 0) return <Pill tone="brand">Coube no disponível</Pill>;
  return <Pill tone="warn">Usou a sobra</Pill>;
}

/** How much of the month's spendable half is gone. Past 100% the overflow is drawn
 *  in the warning tone, since that part came out of the sobra. */
function UsageBar({ usage }: { usage: number }) {
  const within = Math.min(1, usage);
  const over = Math.max(0, Math.min(usage, 2) - 1);
  const scale = Math.max(1, Math.min(usage, 2));
  return (
    <div className="border-t border-hairline px-5 py-3">
      <div className="mb-1.5 flex items-baseline justify-between text-[11.5px] text-ink-3">
        <span>Disponível usado</span>
        <span className="tnum">{pct(usage, 0)}</span>
      </div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-surface-3">
        <span
          className="absolute inset-y-0 left-0"
          style={{ width: `${(within / scale) * 100}%`, background: flow.out }}
        />
        {over > 0 && (
          <span
            className="absolute inset-y-0"
            style={{ left: `${(1 / scale) * 100}%`, width: `${(over / scale) * 100}%`, background: "var(--warn)" }}
          />
        )}
      </div>
    </div>
  );
}
