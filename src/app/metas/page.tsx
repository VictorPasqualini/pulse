import Link from "next/link";
import { loadDataset } from "@/lib/source";
import { readConfig } from "@/lib/config";
import { GOAL_SHARE, goalSummary, type GoalSummary } from "@/lib/goals";
import { EARNING_SHEETS } from "@/lib/earnings";
import { brl, brlSigned, pct } from "@/lib/money";
import { monthLabel, relativeFromNow, todayISO } from "@/lib/dates";
import { flow } from "@/lib/palette";
import { PageHeader, PageShell } from "@/components/chrome/PageHeader";
import { SyncButton } from "@/components/chrome/Toolbar";
import { LoadError, Unconfigured } from "@/components/chrome/DataState";
import { Card, CardHeader, Empty, Pill, StatTile } from "@/components/ui/primitives";
import { DivergingColumns } from "@/components/charts/DivergingColumns";
import { saveSavings } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Metas",
  description: "Metade de tudo que foi recebido deveria estar guardado. Está?",
};

const SHARE = pct(GOAL_SHARE, 0);
const SHEETS = EARNING_SHEETS.map((s) => s.label).join(", ");

const INPUT =
  "w-full rounded-lg border border-hairline bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none placeholder:text-ink-3 focus-visible:border-brand";
const BUTTON =
  "rounded-lg bg-brand px-3.5 py-2 text-[13px] font-semibold text-brand-ink transition-opacity hover:opacity-90";

/**
 * The saving goal over the whole history: half of every payment received (CLT, MEI,
 * ME) should be put away. What is put away is what is invested in renda fixa today,
 * read from the ledger, plus the cofrinhos, typed in by hand.
 */
export default async function GoalsPage() {
  const [result, config] = await Promise.all([loadDataset(), readConfig()]);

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
        <PageHeader title="Metas" />
        <LoadError message={result.message} hint={result.hint} />
      </PageShell>
    );
  }

  const { transactions, earnings, earningsMissing, fetchedAt } = result.dataset;
  const sync = <SyncButton fetchedLabel={`Lido ${relativeFromNow(fetchedAt)}`} />;
  const subtitle = `Meta principal: guardar ${SHARE} de tudo que entrou nas abas ${SHEETS}.`;

  if (earnings.length === 0) {
    return (
      <PageShell>
        <PageHeader title="Metas" subtitle={subtitle} actions={sync} />
        <Card>
          <Empty title="Não encontrei nenhum recebimento nas abas de ganho.">
            <p>
              O Pulse procura as abas {SHEETS}, com as colunas &quot;valor com desconto&quot; (CLT) ou
              &quot;valor sobra&quot; (MEI e ME) e &quot;data&quot; na primeira linha.
            </p>
          </Empty>
        </Card>
      </PageShell>
    );
  }

  const goal = goalSummary(
    earnings,
    transactions,
    config.rules.fixedIncomeTerms,
    config.savings,
    todayISO().slice(0, 4),
  );
  const onTrack = goal.gap >= 0;
  const breakdown = goal.sources.map((s) => `${s.label} ${brl(s.received)}`).join(" · ");

  return (
    <PageShell>
      <PageHeader title="Metas" subtitle={subtitle} actions={sync} />

      {earningsMissing.length > 0 && (
        <p className="mb-4 rounded-lg border border-hairline bg-surface-1 px-4 py-2.5 text-[12.5px] text-ink-2">
          Fora da conta por não terem sido encontradas na planilha: {earningsMissing.join(", ")}.
        </p>
      )}

      <Card className="mb-5 overflow-hidden">
        <div className="grid grid-cols-1 gap-px bg-hairline sm:grid-cols-2 lg:grid-cols-4 [&>*]:bg-surface-1">
          <StatTile accent={flow.in} label="Recebido até hoje" value={brl(goal.received)} footnote={breakdown} />
          <StatTile label={`Meta: ${SHARE} guardado`} value={brl(goal.goal)} footnote={`${SHARE} do recebido`} />
          <StatTile
            accent={flow.invest}
            label="Guardado hoje"
            value={brl(goal.saved)}
            footnote={`${brl(goal.applied)} aplicado em renda fixa + ${brl(goal.boxes)} nos cofrinhos`}
          />
          <StatTile
            hero
            label="Da meta cumprido"
            value={goal.progress != null ? pct(goal.progress, 0) : "—"}
            delta={onTrack ? <Pill tone="brand">Seguindo a meta</Pill> : <Pill tone="warn">Abaixo da meta</Pill>}
            footnote={onTrack ? `${brl(goal.gap)} acima da meta` : `Faltam ${brl(-goal.gap)} para a meta`}
          />
        </div>
        {goal.progress != null && <ProgressBar progress={goal.progress} />}
      </Card>

      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader
            title="Diferença para a meta, ano a ano"
            hint="Guardado no fim de cada ano menos a meta acumulada até ali. Os cofrinhos só entram no ano atual."
          />
          <DivergingColumns
            points={goal.years.map((y) => ({
              key: y.year,
              label: y.year,
              value: y.gap,
              rows: [
                { label: "Meta acumulada", value: brl(y.goalTotal), muted: true },
                { label: "Guardado", value: brl(y.saved), color: flow.invest },
                { label: "Diferença", value: brlSigned(y.gap) },
              ],
              note: y.progress != null ? `${pct(y.progress, 0)} da meta` : undefined,
            }))}
            upLabel="Acima da meta"
            downLabel="Abaixo da meta"
            valueLabel="Diferença"
            height={220}
          />
        </Card>

        <Card>
          <CardHeader title="Por fonte de ganho" hint="Valor líquido recebido, já sem descontos e impostos" />
          <div className="overflow-x-auto px-2 pb-3">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="text-right text-[11.5px] text-ink-3">
                  <th className="px-3 py-1.5 text-left font-medium">Fonte</th>
                  <th className="hidden px-3 py-1.5 text-left font-medium sm:table-cell">Período</th>
                  <th className="px-3 py-1.5 font-medium">Recebido</th>
                  <th className="px-3 py-1.5 font-medium">Meta ({SHARE})</th>
                  <th className="px-3 py-1.5 font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {goal.sources.map((s) => (
                  <tr key={s.label} className="tnum border-t border-hairline text-right">
                    <td className="px-3 py-2 text-left text-ink-2">
                      {s.label}
                      <span className="ml-1.5 text-[11.5px] text-ink-3">{s.count} pagamentos</span>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2 text-left text-ink-3 sm:table-cell">
                      {monthLabel(s.first.slice(0, 7))} – {monthLabel(s.last.slice(0, 7))}
                    </td>
                    <td className="px-3 py-2 text-ink">{brl(s.received)}</td>
                    <td className="px-3 py-2 text-ink-2">{brl(s.received * GOAL_SHARE)}</td>
                    <td className="px-3 py-2 text-ink-3">{pct(s.received / goal.received, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader
          title="Ano a ano"
          hint="Meta acumulada desde o primeiro recebimento contra o que estava guardado no fim de cada ano. O ano atual está em andamento e é o único com os cofrinhos."
        />
        <YearTable goal={goal} />
      </Card>

      <Card className="mb-5">
        <CardHeader
          title="Cofrinhos"
          hint={
            config.savingsUpdatedAt
              ? `Saldos digitados à mão, atualizados ${relativeFromNow(config.savingsUpdatedAt)}. Atualize quando mudarem.`
              : "Dinheiro guardado fora da planilha. Digite o saldo atual de cada um."
          }
        />
        <SavingsForm boxes={goal.savings} />
      </Card>

      <Card>
        <CardHeader
          title="Renda fixa por aplicação"
          hint="Aplicado hoje é o que entrou menos o que saiu de cada aplicação, nunca abaixo de zero: uma aplicação resgatada com rendimento conta zero, sem descontar das outras."
        />
        <AssetTable goal={goal} />
        <p className="border-t border-hairline px-5 py-3 text-[12px] text-ink-3">
          Fora da conta: {brl(goal.otherContributed)} aplicados em FIIs, ações e outros investimentos que não são
          renda fixa. Para mudar o que conta como renda fixa, ajuste os termos em{" "}
          <Link className="text-brand underline" href="/configuracao">
            configuração
          </Link>
          .
        </p>
      </Card>
    </PageShell>
  );
}

function YearTable({ goal }: { goal: GoalSummary }) {
  const labels = goal.sources.map((s) => s.label);
  return (
    <div className="overflow-x-auto px-2 pb-3">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="text-right text-[11.5px] text-ink-3">
            <th className="px-3 py-1.5 text-left font-medium">Ano</th>
            {labels.map((label) => (
              <th key={label} className="hidden px-3 py-1.5 font-medium lg:table-cell">
                {label}
              </th>
            ))}
            <th className="px-3 py-1.5 font-medium">Recebido</th>
            <th className="hidden px-3 py-1.5 font-medium sm:table-cell">Meta do ano</th>
            <th className="px-3 py-1.5 font-medium">Meta acumulada</th>
            <th className="hidden px-3 py-1.5 font-medium md:table-cell">Renda fixa</th>
            <th className="hidden px-3 py-1.5 font-medium md:table-cell">Cofrinhos</th>
            <th className="px-3 py-1.5 font-medium">Guardado</th>
            <th className="px-3 py-1.5 font-medium">Diferença</th>
            <th className="px-3 py-1.5 font-medium">Cumprido</th>
            <th className="hidden px-3 py-1.5 text-left font-medium md:table-cell" />
          </tr>
        </thead>
        <tbody>
          {[...goal.years].reverse().map((y) => (
            <tr key={y.year} className="tnum border-t border-hairline text-right">
              <td className="px-3 py-2 text-left text-ink-2">{y.year}</td>
              {labels.map((label) => (
                <td key={label} className="hidden px-3 py-2 text-ink-3 lg:table-cell">
                  {y.bySource[label] ? brl(y.bySource[label]) : "—"}
                </td>
              ))}
              <td className="px-3 py-2 text-ink">{brl(y.received)}</td>
              <td className="hidden px-3 py-2 text-ink-3 sm:table-cell">{brl(y.goal)}</td>
              <td className="px-3 py-2 text-ink-2">{brl(y.goalTotal)}</td>
              <td className="hidden px-3 py-2 text-ink-3 md:table-cell">{brl(y.applied)}</td>
              <td className="hidden px-3 py-2 text-ink-3 md:table-cell">{y.boxes ? brl(y.boxes) : "—"}</td>
              <td className="px-3 py-2 text-ink">{brl(y.saved)}</td>
              <td className={`px-3 py-2 font-medium ${y.gap < 0 ? "text-bad" : "text-good"}`}>{brlSigned(y.gap)}</td>
              <td className="px-3 py-2 font-medium text-ink">{y.progress != null ? pct(y.progress, 0) : "—"}</td>
              <td className="hidden px-3 py-2 text-left md:table-cell">
                {y.gap >= 0 ? <Pill tone="brand">Cobria a meta</Pill> : <Pill tone="warn">Abaixo</Pill>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssetTable({ goal }: { goal: GoalSummary }) {
  if (goal.assets.length === 0) {
    return <Empty title="Nenhum investimento de renda fixa encontrado nos lançamentos." />;
  }
  return (
    <div className="overflow-x-auto px-2 pb-3">
      <table className="w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="text-right text-[11.5px] text-ink-3">
            <th className="px-3 py-1.5 text-left font-medium">Aplicação</th>
            <th className="hidden px-3 py-1.5 text-left font-medium sm:table-cell">Período</th>
            <th className="px-3 py-1.5 font-medium">Aplicado</th>
            <th className="px-3 py-1.5 font-medium">Resgatado</th>
            <th className="px-3 py-1.5 font-medium">Aplicado hoje</th>
          </tr>
        </thead>
        <tbody>
          {goal.assets.map((a) => (
            <tr key={a.name} className="tnum border-t border-hairline text-right">
              <td className="max-w-[16rem] truncate px-3 py-2 text-left text-ink-2">{a.name}</td>
              <td className="hidden whitespace-nowrap px-3 py-2 text-left text-ink-3 sm:table-cell">
                {monthLabel(a.first.slice(0, 7))} – {monthLabel(a.last.slice(0, 7))}
              </td>
              <td className="px-3 py-2 text-ink">{brl(a.contributed)}</td>
              <td className="px-3 py-2 text-ink-3">{a.withdrawn ? brl(a.withdrawn) : "—"}</td>
              <td className={`px-3 py-2 font-medium ${a.applied > 0 ? "text-ink" : "text-ink-3"}`}>
                {a.applied > 0 ? brl(a.applied) : "Resgatado"}
              </td>
            </tr>
          ))}
          <tr className="tnum border-t-2 border-hairline-strong text-right font-medium">
            <td className="px-3 py-2 text-left text-ink">Total</td>
            <td className="hidden sm:table-cell" />
            <td className="px-3 py-2 text-ink">{brl(goal.contributed)}</td>
            <td className="px-3 py-2 text-ink-2">{brl(goal.withdrawn)}</td>
            <td className="px-3 py-2 text-ink">{brl(goal.applied)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** The cofrinhos, editable in place. One blank row adds a new one; clearing a
 *  balance removes it. */
function SavingsForm({ boxes }: { boxes: { name: string; amount: number }[] }) {
  const rows: { name: string; amount: number | null }[] = [...boxes, { name: "", amount: null }];
  const total = boxes.reduce((sum, b) => sum + b.amount, 0);
  return (
    <form action={saveSavings} className="px-5 pb-5">
      <input type="hidden" name="rows" value={rows.length} />
      <div className="flex flex-col gap-2">
        {rows.map((box, i) => (
          <div key={i} className="grid grid-cols-[1fr_9.5rem] gap-2">
            <input
              name={`box.${i}.name`}
              type="text"
              defaultValue={box.name}
              placeholder={box.amount == null ? "Novo cofrinho" : `Cofrinho ${i + 1}`}
              aria-label="Nome do cofrinho"
              className={INPUT}
            />
            <input
              name={`box.${i}.amount`}
              type="text"
              inputMode="decimal"
              defaultValue={box.amount == null ? "" : box.amount.toFixed(2).replace(".", ",")}
              placeholder="0,00"
              aria-label="Saldo"
              className={`${INPUT} tnum text-right`}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-ink-3">
          Total: <span className="tnum font-medium text-ink">{brl(total)}</span> · saldo vazio remove o cofrinho
        </p>
        <button type="submit" className={BUTTON}>
          Salvar cofrinhos
        </button>
      </div>
    </form>
  );
}

/** Share of the goal reached. Past 100% the bar is full and the extra is the
 *  brand tone; short of it, the missing part stays as track. */
function ProgressBar({ progress }: { progress: number }) {
  const width = Math.max(0, Math.min(1, progress)) * 100;
  return (
    <div className="border-t border-hairline px-5 py-3">
      <div className="mb-1.5 flex items-baseline justify-between text-[11.5px] text-ink-3">
        <span>Guardado ÷ meta</span>
        <span className="tnum">{pct(progress, 0)}</span>
      </div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-surface-3">
        <span className="absolute inset-y-0 left-0" style={{ width: `${width}%`, background: flow.invest }} />
      </div>
    </div>
  );
}
