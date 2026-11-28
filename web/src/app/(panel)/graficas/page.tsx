import { Suspense } from "react";

import { BolivarChart, CategoryChart, WeeklyChart } from "@/components/charts";
import { ChevronRightIcon } from "@/components/icons";
import { Card, Chip, Empty, LinkBanner, Loading } from "@/components/panel";
import {
  getBalances,
  getBolivarRates,
  getSession,
  getSpendingByCategory,
  getSpendingByWeek,
} from "@/lib/data";
import {
  formatAmount,
  formatDay,
  formatPercent,
  formatRate,
  formatUsd,
  localToday,
  RATE_SOURCE_LABELS,
} from "@/lib/format";

export const metadata = { title: "Gráficas · Asistente de gastos" };

const PERIODS = [7, 30, 90] as const;
const WEEKS = 12;
const BOLIVAR_DAYS = 90;

export default function ChartsPage({ searchParams }: PageProps<"/graficas">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold tracking-tight">Gráficas</h1>
      <Suspense fallback={<Loading />}>
        <Charts searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tabla con los mismos datos de la gráfica: la alternativa textual (y para lectores). */
function DataTable({ headers, rows }: { headers: [string, string]; rows: [string, string][] }) {
  return (
    <details className="group text-sm">
      <summary className="flex [&::-webkit-details-marker]:hidden min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-accent hover:text-accent-soft">
        <ChevronRightIcon className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        Ver datos
      </summary>
      <table className="mt-2 w-full text-left">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-1 font-normal">{headers[0]}</th>
            <th className="py-1 text-right font-normal">{headers[1]}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([a, b]) => (
            <tr key={a}>
              <td className="py-1">{a}</td>
              <td className="py-1 text-right font-semibold">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

async function Charts({ searchParams }: Pick<PageProps<"/graficas">, "searchParams">) {
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const raw = (await searchParams).dias;
  const days = PERIODS.find((p) => String(p) === (Array.isArray(raw) ? raw[0] : raw)) ?? 30;
  const to = localToday(user.timezone);
  const from = localToday(user.timezone, -(days - 1));

  const [categories, weeks, bolivar, balances] = await Promise.all([
    getSpendingByCategory(from, to),
    getSpendingByWeek(WEEKS),
    getBolivarRates(BOLIVAR_DAYS),
    getBalances(),
  ]);
  const categoryTotal = categories.reduce((sum, c) => sum + c.totalUsd, 0);
  const bolivarSeries = bolivar.map((r) => ({ day: r.day, bsPerUsd: 1 / r.usdPerUnit }));
  const first = bolivar.at(0);
  const last = bolivar.at(-1);
  const vesBalance = balances
    .filter((b) => b.currency === "VES")
    .reduce((sum, b) => sum + b.balance, 0);

  return (
    <>
      <Card
        title="Gasto por categoría"
        action={
          <nav aria-label="Periodo" className="flex rounded-full border border-line bg-field p-1">
            {PERIODS.map((p) => (
              <Chip key={p} solid href={`/graficas?dias=${p}`} active={p === days}>
                {p} días
              </Chip>
            ))}
          </nav>
        }
      >
        <p className="text-sm text-muted">
          Últimos {days} días, en USD al momento de cada gasto · total{" "}
          <span className="font-bold text-foreground">{formatUsd(categoryTotal)}</span>
        </p>
        {categories.length === 0 ? (
          <Empty>No hay gastos en este periodo.</Empty>
        ) : (
          <>
            <CategoryChart data={categories} />
            <DataTable
              headers={["Categoría", "Gasto (USD)"]}
              rows={categories.map((c) => [c.category, formatUsd(c.totalUsd)])}
            />
          </>
        )}
      </Card>

      <Card title="Gasto por semana">
        <p className="text-sm text-muted">Últimas {WEEKS} semanas (de lunes a domingo), en USD.</p>
        <WeeklyChart data={weeks} />
        <DataTable
          headers={["Semana del", "Gasto (USD)"]}
          rows={weeks.map((w) => [formatDay(w.weekStart, "medium"), formatUsd(w.expensesUsd)])}
        />
      </Card>

      <Card title="Poder adquisitivo del bolívar">
        {first && last ? (
          <>
            <BolivarSummary
              source={RATE_SOURCE_LABELS[last.source] ?? last.source}
              firstDay={first.day}
              firstRate={first.usdPerUnit}
              lastRate={last.usdPerUnit}
              vesBalance={vesBalance}
            />
            <BolivarChart data={bolivarSeries} />
            <DataTable
              headers={["Día", "Bs por 1 USD"]}
              rows={bolivarSeries.map((r) => [formatDay(r.day, "medium"), formatRate(r.bsPerUsd)])}
            />
          </>
        ) : (
          <Empty>Todavía no hay tasas del bolívar guardadas con tu fuente.</Empty>
        )}
      </Card>
    </>
  );
}

function BolivarSummary({
  source,
  firstDay,
  firstRate,
  lastRate,
  vesBalance,
}: {
  source: string;
  firstDay: string;
  firstRate: number;
  lastRate: number;
  vesBalance: number;
}) {
  // Variación de usd_per_unit: negativa = cada bolívar compra menos dólares (como el bot).
  const change = (lastRate / firstRate - 1) * 100;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted">
        Bs por cada USD con la tasa {source}, desde el {formatDay(firstDay, "medium")}. Si la línea
        sube, cada bolívar compra menos dólares.
      </p>
      <p className="text-[28px] font-extrabold tracking-tight" data-testid="bolivar-change">
        {formatPercent(Number(change.toFixed(2)))}
      </p>
      <p className="text-sm">
        {change < 0
          ? "Tus bolívares compran menos dólares que al inicio del periodo."
          : change > 0
            ? "Tus bolívares compran más dólares que al inicio del periodo."
            : "El bolívar no cambió frente al dólar en este periodo."}
        {vesBalance > 0 ? (
          <>
            {" "}
            Tu saldo de {formatAmount(vesBalance, "VES")} Bs valía{" "}
            {formatUsd(vesBalance * firstRate)} y hoy vale {formatUsd(vesBalance * lastRate)}.
          </>
        ) : null}
      </p>
    </div>
  );
}
