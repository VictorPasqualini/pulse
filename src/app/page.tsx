import Link from "next/link";
import { loadDataset } from "@/lib/source";
import { readConfig } from "@/lib/config";
import { defaultMonth } from "@/lib/metrics";
import { monthlyBudget } from "@/lib/budget";
import { brl, brlCompact, change, pctSigned } from "@/lib/money";
import { monthLabel, relativeFromNow } from "@/lib/dates";
import { flow } from "@/lib/palette";
import { PageHeader, PageShell } from "@/components/chrome/PageHeader";
import { MonthPicker, SyncButton } from "@/components/chrome/Toolbar";
import { LoadError, Unconfigured } from "@/components/chrome/DataState";
import { Card, CardHeader, Delta, Empty, StatTile } from "@/components/ui/primitives";
import { FlowColumns } from "@/components/charts/FlowColumns";
import { SegmentTable } from "@/components/budget/SegmentTable";
import { SegmentMatrix } from "@/components/budget/SegmentMatrix";

export const dynamic = "force-dynamic";

const WINDOW = 12;

/**
 * The month, by segment. Ganho is salário only; gasto is every saída minus what came
 * back into its segment; investments are left out in both directions. Months follow
 * the payment date, so a card purchase lands on the month of its fatura.
 */
export default async function DashboardPage({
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
        <PageHeader title="Painel" />
        <LoadError message={result.message} hint={result.hint} />
      </PageShell>
    );
  }

  const { transactions, fetchedAt, sourceLabel, usedSheet } = result.dataset;
  const subtitle = `${sourceLabel}${usedSheet ? ` · aba ${usedSheet}` : ""}`;
  const sync = <SyncButton fetchedLabel={`Lido ${relativeFromNow(fetchedAt)}`} />;
  const incomeSegments = config.rules.incomeSegments;

  const all = monthlyBudget(transactions, incomeSegments);
  const months = all.filter((m) => m.count > 0).map((m) => m.key).reverse();

  if (months.length === 0) {
    return (
      <PageShell>
        <PageHeader title="Painel" subtitle={subtitle} actions={sync} />
        <Card>
          <Empty title="A planilha foi lida, mas nenhuma linha virou lançamento.">
            <p>
              Normalmente é o mapeamento das colunas: o Pulse precisa saber qual coluna é a data e
              qual é o valor. Confira em{" "}
              <Link className="text-brand underline" href="/configuracao">
                configuração
              </Link>
              .
            </p>
          </Empty>
        </Card>
      </PageShell>
    );
  }

  const current = mes && months.includes(mes) ? mes : defaultMonth(months);
  const index = all.findIndex((m) => m.key === current);
  const month = all[index];
  const shown = all.slice(Math.max(0, index - (WINDOW - 1)), index + 1);

  // Average of the three months before this one, skipping empty ones.
  const previous = all.slice(Math.max(0, index - 3), index).filter((m) => m.count > 0);
  const avg = (pick: (m: (typeof all)[number]) => number) =>
    previous.length ? previous.reduce((sum, m) => sum + pick(m), 0) / previous.length : null;
  const avgIncome = avg((m) => m.income);
  const avgExpense = avg((m) => m.expense);
  const incomeDelta = avgIncome ? change(month.income, avgIncome) : null;
  const expenseDelta = avgExpense ? change(month.expense, avgExpense) : null;

  return (
    <PageShell>
      <PageHeader
        title="Painel"
        subtitle={subtitle}
        actions={sync}
        filters={<MonthPicker months={months} current={current} />}
      />

      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-y divide-hairline sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <StatTile
            hero
            label="Saldo do mês"
            value={brl(month.balance)}
            footnote={
              month.income > 0
                ? `${Math.round((month.balance / month.income) * 100)}% do ganho sobrou`
                : "Sem salário neste mês"
            }
          />
          <StatTile
            accent={flow.in}
            label="Ganho"
            value={brl(month.income)}
            delta={
              incomeDelta != null ? (
                <Delta value={pctSigned(incomeDelta, 0)} label="vs. média de 3 meses" />
              ) : undefined
            }
            footnote={`Só ${incomeSegments.join(", ")}`}
          />
          <StatTile
            accent={flow.out}
            label="Gasto"
            value={brl(month.expense)}
            delta={
              expenseDelta != null ? (
                <Delta value={pctSigned(expenseDelta, 0)} label="vs. média de 3 meses" goodWhen="down" />
              ) : undefined
            }
            footnote={
              month.offsets > 0
                ? `${brl(month.gross)} gastos − ${brl(month.offsets)} que voltaram`
                : avgExpense != null
                  ? `Média: ${brlCompact(avgExpense)}`
                  : undefined
            }
          />
        </div>
      </Card>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1.15fr]">
        <Card>
          <CardHeader
            title="Ganho e gasto por mês"
            hint={`Últimos ${shown.length} meses, pela data de pagamento. Investimentos fora.`}
          />
          <FlowColumns
            series={shown.map((m) => ({ key: m.key, income: m.income, expense: m.expense, net: m.balance }))}
            emphasis={current}
            inLabel="Ganho"
            outLabel="Gasto"
          />
        </Card>

        <Card>
          <CardHeader
            title="Gasto por segmento"
            hint={`${monthLabel(current, "long")} · estornos e reembolsos abatem o próprio segmento`}
          />
          <SegmentTable segments={month.segments} base={month.expense} month={current} />
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Segmentos mês a mês"
          hint="Gasto líquido de cada segmento. Clique num valor para ver os lançamentos."
        />
        <SegmentMatrix
          periods={shown.map((m) => ({ ...m, label: monthLabel(m.key) }))}
          emphasis={current}
          linkMonths
        />
      </Card>
    </PageShell>
  );
}
