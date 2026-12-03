import { loadDataset } from "@/lib/source";
import { readConfig } from "@/lib/config";
import { defaultMonth } from "@/lib/metrics";
import { purchaseMonthTotals, purchaseMonths, weeklyBudget } from "@/lib/budget";
import { brl } from "@/lib/money";
import { monthLabel, relativeFromNow } from "@/lib/dates";
import { flow } from "@/lib/palette";
import { PageHeader, PageShell } from "@/components/chrome/PageHeader";
import { MonthPicker, SyncButton } from "@/components/chrome/Toolbar";
import { LoadError, Unconfigured } from "@/components/chrome/DataState";
import { Card, CardHeader, Empty, StatTile } from "@/components/ui/primitives";
import { WeekColumns } from "@/components/charts/WeekColumns";
import { SegmentTable } from "@/components/budget/SegmentTable";
import { SegmentMatrix } from "@/components/budget/SegmentMatrix";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Semanas",
  description: "Gasto por semana e por segmento, pela data da compra.",
};

/**
 * The month cut into weeks, by purchase date: a card purchase counts in the week it
 * was made, not in the month its fatura is paid. Same rule as the painel otherwise —
 * ganho is salário, estornos abate their segment, investments stay out.
 */
export default async function WeeksPage({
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
        <PageHeader title="Semanas" />
        <LoadError message={result.message} hint={result.hint} />
      </PageShell>
    );
  }

  const { transactions, fetchedAt } = result.dataset;
  const sync = <SyncButton fetchedLabel={`Lido ${relativeFromNow(fetchedAt)}`} />;
  const incomeSegments = config.rules.incomeSegments;
  const months = purchaseMonths(transactions, incomeSegments);

  if (months.length === 0) {
    return (
      <PageShell>
        <PageHeader title="Semanas" actions={sync} />
        <Card>
          <Empty title="Nenhum lançamento para dividir em semanas." />
        </Card>
      </PageShell>
    );
  }

  const current = mes && months.includes(mes) ? mes : defaultMonth(months);
  const weeks = weeklyBudget(transactions, incomeSegments, current);
  const total = purchaseMonthTotals(transactions, incomeSegments, current);
  const spending = weeks.filter((w) => w.expense !== 0);
  const average = spending.length ? total.expense / spending.length : 0;
  const top = weeks.reduce((best, w) => (w.expense > best.expense ? w : best), weeks[0]);

  return (
    <PageShell>
      <PageHeader
        title="Semanas"
        subtitle="Pela data da compra · semanas começando na segunda-feira"
        actions={sync}
        filters={<MonthPicker months={months} current={current} />}
      />

      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-y divide-hairline sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <StatTile
            accent={flow.out}
            label="Gasto no mês"
            value={brl(total.expense)}
            footnote={
              total.offsets > 0
                ? `${brl(total.gross)} gastos − ${brl(total.offsets)} que voltaram`
                : `Compras feitas em ${monthLabel(current, "long")}`
            }
          />
          <StatTile
            label="Média por semana"
            value={brl(average)}
            footnote={`${spending.length} de ${weeks.length} semanas com gasto`}
          />
          <StatTile
            label="Semana mais cara"
            value={top && top.expense > 0 ? brl(top.expense) : "—"}
            footnote={top && top.expense > 0 ? `Dias ${top.label}` : undefined}
          />
        </div>
      </Card>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1.15fr]">
        <Card>
          <CardHeader
            title="Gasto por semana"
            hint={`${monthLabel(current, "long")} · a linha é a média das semanas`}
          />
          <WeekColumns
            weeks={weeks.map((w) => ({
              week: Number(w.key),
              label: w.label,
              amount: Math.max(0, w.expense),
              count: w.count,
            }))}
          />
        </Card>

        <Card>
          <CardHeader title="Gasto por segmento no mês" hint="Soma das semanas, pela data da compra" />
          <SegmentTable segments={total.segments} base={total.expense} />
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Segmentos semana a semana"
          hint={`${monthLabel(current, "long")} · ganho, gasto líquido por segmento e saldo de cada semana`}
        />
        <SegmentMatrix periods={weeks.map((w) => ({ ...w, label: `Sem ${w.key} · ${w.label}` }))} />
      </Card>
    </PageShell>
  );
}
