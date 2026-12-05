import { Suspense } from "react";

import {
  BolivarChart,
  CategoryChart,
  CategoryStackChart,
  TrendChart,
  WeeklyChart,
} from "@/components/charts";
import { DataTable, Legend } from "@/components/data-table";
import { Card, Chip, Empty, LinkBanner, Loading } from "@/components/panel";
import { SpendingCalendar } from "@/components/spending-calendar";
import {
  getBalances,
  getBolivarRates,
  getDailyTotals,
  getFirstDay,
  getSession,
  getSpendingByCategory,
  getSpendingByMonthCategory,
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
import {
  categoryStack,
  COMPARE_MODES,
  type CompareMode,
  comparisonRange,
  comparisonRows,
  monthLabel,
  OTHER,
  percentChange,
  presetRange,
  type Range,
  RANGE_PRESETS,
  rangeLabel,
  type RangePreset,
  trend,
  trendLabel,
  validateRange,
} from "@/lib/trends";

export const metadata = { title: "Gráficas · Asistente de gastos" };

const WEEKS = 12;
const BOLIVAR_DAYS = 90;

const TABS = {
  resumen: "Resumen",
  tendencia: "Tendencia",
  comparar: "Comparar",
  calendario: "Calendario",
} as const;
type Tab = keyof typeof TABS;
type RangeChoice = RangePreset | "personalizado";

/** Lo que va en la URL: `?vista=&rango=&desde=&hasta=&comparar=`. */
type View = { tab: Tab; choice: RangeChoice; from?: string; to?: string; compare: CompareMode };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function readView(params: Record<string, string | string[] | undefined>): View {
  const tab = first(params.vista);
  const choice = first(params.rango);
  const from = first(params.desde);
  const to = first(params.hasta);
  const compare = first(params.comparar);
  return {
    tab: tab && tab in TABS ? (tab as Tab) : "resumen",
    choice:
      choice === "personalizado" || (choice && choice in RANGE_PRESETS)
        ? (choice as RangeChoice)
        : "mes",
    from: from && DAY.test(from) ? from : undefined,
    to: to && DAY.test(to) ? to : undefined,
    compare: compare === "anio" ? "anio" : "anterior",
  };
}

/** Enlace a /graficas con la vista actual y los cambios de `patch`, sin los valores por defecto. */
function hrefTo(view: View, patch: Partial<View>): string {
  const v = { ...view, ...patch };
  const query = new URLSearchParams();
  if (v.tab !== "resumen") query.set("vista", v.tab);
  if (v.choice !== "mes") query.set("rango", v.choice);
  if (v.choice === "personalizado" && v.from && v.to) {
    query.set("desde", v.from);
    query.set("hasta", v.to);
  }
  if (v.compare !== "anterior") query.set("comparar", v.compare);
  const text = query.toString();
  return text ? `/graficas?${text}` : "/graficas";
}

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

async function Charts({ searchParams }: Pick<PageProps<"/graficas">, "searchParams">) {
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const view = readView(await searchParams);
  const today = localToday(user.timezone);
  const firstDay = await getFirstDay(user.timezone);

  // El rango efectivo: el atajo o el personalizado, recortado al primer movimiento. Si el
  // personalizado no sirve, se avisa y se usa «Este mes».
  const raw =
    view.choice === "personalizado"
      ? { from: view.from ?? presetRange("mes", today).from, to: view.to ?? today }
      : presetRange(view.choice, today);
  const checked = validateRange(raw.from, raw.to, today, firstDay);
  const range = checked.ok ? checked.range : presetRange("mes", today);
  const rangeError = checked.ok ? null : checked.error;

  return (
    <>
      <nav aria-label="Vista" className="flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Chip key={t} solid href={hrefTo(view, { tab: t })} active={view.tab === t}>
            {TABS[t]}
          </Chip>
        ))}
      </nav>
      <RangePicker view={view} range={range} today={today} firstDay={firstDay} error={rangeError} />
      {view.tab === "resumen" ? <Summary range={range} /> : null}
      {view.tab === "tendencia" ? <Trend range={range} /> : null}
      {view.tab === "comparar" ? <Compare range={range} view={view} /> : null}
      {view.tab === "calendario" ? <Calendar range={range} /> : null}
    </>
  );
}

/**
 * Rango compartido por las cuatro vistas: atajos como enlaces y «Personalizado» con dos campos
 * de fecha en un formulario GET, así el rango queda en la URL (se puede recargar y compartir).
 */
function RangePicker({
  view,
  range,
  today,
  firstDay,
  error,
}: {
  view: View;
  range: Range;
  today: string;
  firstDay: string | null;
  error: string | null;
}) {
  return (
    <section aria-label="Rango de fechas" className="glass flex flex-col gap-3 rounded-3xl p-4">
      <nav aria-label="Rango" className="flex flex-wrap gap-2">
        {(Object.keys(RANGE_PRESETS) as RangePreset[]).map((p) => (
          <Chip key={p} solid href={hrefTo(view, { choice: p })} active={view.choice === p}>
            {RANGE_PRESETS[p]}
          </Chip>
        ))}
        <Chip
          solid
          href={hrefTo(view, { choice: "personalizado", from: range.from, to: range.to })}
          active={view.choice === "personalizado"}
        >
          Personalizado
        </Chip>
      </nav>
      {view.choice === "personalizado" ? (
        <form action="/graficas" className="flex flex-wrap items-end gap-3">
          {view.tab !== "resumen" ? <input type="hidden" name="vista" value={view.tab} /> : null}
          <input type="hidden" name="rango" value="personalizado" />
          {view.compare !== "anterior" ? (
            <input type="hidden" name="comparar" value={view.compare} />
          ) : null}
          <DateField label="Desde" name="desde" value={range.from} min={firstDay} max={today} />
          <DateField label="Hasta" name="hasta" value={range.to} min={firstDay} max={today} />
          <button className="btn-accent h-11 rounded-full px-5 text-sm font-bold">Aplicar</button>
        </form>
      ) : (
        <p className="text-xs text-faint">{rangeLabel(range)}</p>
      )}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function DateField({
  label,
  name,
  value,
  min,
  max,
}: {
  label: string;
  name: string;
  value: string;
  min: string | null;
  max: string;
}) {
  return (
    <label className="flex flex-1 flex-col gap-1 text-xs text-faint">
      {label}
      <input
        type="date"
        name={name}
        defaultValue={value}
        min={min ?? undefined}
        max={max}
        required
        className="h-11 rounded-[18px] border border-line bg-field px-3 text-sm text-foreground [color-scheme:dark]"
      />
    </label>
  );
}

// ---- Resumen: lo de siempre, con el gasto por categoría en el rango ----

async function Summary({ range }: { range: Range }) {
  const [categories, weeks, bolivar, balances] = await Promise.all([
    getSpendingByCategory(range.from, range.to),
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
      <Card title="Gasto por categoría">
        <p className="text-sm text-muted">
          Del {rangeLabel(range)}, en USD al momento de cada gasto · total{" "}
          <span className="font-bold text-foreground">{formatUsd(categoryTotal)}</span>
        </p>
        {categories.length === 0 ? (
          <Empty>No hay gastos en este rango.</Empty>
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

// ---- Tendencia: ingresos y gastos por mes, y gasto por mes y categoría ----

async function Trend({ range }: { range: Range }) {
  const [days, monthCategories] = await Promise.all([
    getDailyTotals(range.from, range.to),
    getSpendingByMonthCategory(range.from, range.to),
  ]);
  const t = trend(days, range);
  const empty = days.every((d) => d.incomeUsd === 0 && d.expensesUsd === 0);
  const stack = categoryStack(monthCategories, range);
  const colors = stack.categories.map((c, i) =>
    c === OTHER ? "var(--chart-other)" : `var(--chart-cat-${i + 1})`,
  );
  const axis = t.points.map((p) =>
    t.unit === "month" ? monthLabel(p.start) : trendLabel(p, "week", range),
  );

  return (
    <>
      <Card title="Ingresos y gastos">
        {empty ? (
          <Empty>No hay movimientos en este rango.</Empty>
        ) : (
          <>
            <p className="text-sm text-muted">
              {t.unit === "month" ? "Por mes" : "Por semana (de lunes a domingo)"}, del{" "}
              {rangeLabel(range)}, en USD al momento de cada movimiento.
            </p>
            <Legend
              items={[
                {
                  label: "Ingresos",
                  color: "var(--chart-income)",
                  value: formatUsd(t.points.reduce((s, p) => s + p.incomeUsd, 0)),
                },
                {
                  label: "Gastos",
                  color: "var(--chart-expense)",
                  dashed: true,
                  value: formatUsd(t.points.reduce((s, p) => s + p.expensesUsd, 0)),
                },
              ]}
            />
            <TrendChart points={t.points} labels={axis} />
            {t.points.some((p) => p.partial) ? (
              <p className="text-xs text-faint">
                Los puntos huecos son {t.unit === "month" ? "meses" : "semanas"} a medias (el rango
                los corta o todavía no terminan), así que no se unen a la línea.
              </p>
            ) : null}
            <DataTable
              headers={[t.unit === "month" ? "Mes" : "Semana del", "Ingresos", "Gastos"]}
              rows={t.points.map((p) => [
                trendLabel(p, t.unit, range),
                formatUsd(p.incomeUsd),
                formatUsd(p.expensesUsd),
              ])}
            />
          </>
        )}
      </Card>

      <Card title="Gasto por mes y categoría">
        {stack.categories.length === 0 ? (
          <Empty>No hay gastos en este rango.</Empty>
        ) : (
          <>
            <p className="text-sm text-muted">
              Las 5 categorías con más gasto del rango; el resto va junto en «otras categorías».
            </p>
            <Legend items={stack.categories.map((label, i) => ({ label, color: colors[i] }))} />
            <CategoryStackChart
              categories={stack.categories}
              colors={colors}
              months={stack.months.map((m) => ({ label: monthLabel(m.month), values: m.values }))}
            />
            <DataTable
              headers={["Mes", ...stack.categories, "Total"]}
              rows={stack.months.map((m) => [
                monthLabel(m.month, true),
                ...m.values.map((v) => formatUsd(v)),
                formatUsd(m.total),
              ])}
            />
          </>
        )}
      </Card>
    </>
  );
}

// ---- Comparar: el rango contra el periodo anterior o el del año pasado ----

async function Compare({ range, view }: { range: Range; view: View }) {
  const previous = comparisonRange(range, view.compare);
  const [current, before] = await Promise.all([
    getSpendingByCategory(range.from, range.to),
    getSpendingByCategory(previous.from, previous.to),
  ]);
  const now = current.reduce((s, c) => s + c.totalUsd, 0);
  const then = before.reduce((s, c) => s + c.totalUsd, 0);
  const change = percentChange(now, then);
  const pct = change === null ? "" : formatPercent(Math.abs(change)).replace("+", "");
  const rows = comparisonRows(current, before);
  const max = Math.max(...rows.flatMap((r) => [r.current, r.previous]), 0);
  const width = (v: number) => `${max > 0 ? Math.max((v / max) * 100, v > 0 ? 1.5 : 0) : 0}%`;
  const currentLabel = rangeLabel(range);
  const previousLabel = rangeLabel(previous);

  return (
    <Card title="Comparar con otro periodo">
      <nav aria-label="Comparar con" className="flex flex-wrap gap-2">
        {(Object.keys(COMPARE_MODES) as CompareMode[]).map((m) => (
          <Chip key={m} solid href={hrefTo(view, { compare: m })} active={view.compare === m}>
            {COMPARE_MODES[m]}
          </Chip>
        ))}
      </nav>
      <p className="text-sm text-muted">
        {currentLabel} contra {previousLabel}, a la misma altura.
      </p>
      {current.length === 0 && before.length === 0 ? (
        <Empty>No hay gastos en ninguno de los dos periodos.</Empty>
      ) : before.length === 0 ? (
        <Empty>No hay gastos entre {previousLabel}, así que no hay con qué comparar.</Empty>
      ) : (
        <>
          <p data-testid="comparison-verdict">
            {formatUsd(now)} frente a {formatUsd(then)}.{" "}
            {change === null || change === 0
              ? "Gastaste lo mismo."
              : `Gastaste un ${pct} ${change > 0 ? "más" : "menos"}.`}
          </p>
          <Legend
            items={[
              { label: currentLabel, color: "var(--chart-current)" },
              { label: previousLabel, color: "var(--chart-previous)" },
            ]}
          />
          <ul aria-hidden="true" className="flex flex-col gap-3.5">
            {rows.map((r) => (
              <li key={r.category} className="flex flex-col gap-1.5">
                <span className="text-sm">{r.category}</span>
                {[
                  { value: r.current, color: "var(--chart-current)" },
                  { value: r.previous, color: "var(--chart-previous)" },
                ].map((bar, i) => (
                  <span key={i} className="flex items-center gap-3 text-xs text-faint">
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-chip">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: width(bar.value), background: bar.color }}
                      />
                    </span>
                    <span className="w-20 text-right">{formatUsd(bar.value)}</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
          <DataTable
            headers={["Categoría", currentLabel, previousLabel]}
            rows={rows.map((r) => [r.category, formatUsd(r.current), formatUsd(r.previous)])}
          />
        </>
      )}
    </Card>
  );
}

// ---- Calendario de calor ----

async function Calendar({ range }: { range: Range }) {
  const days = await getDailyTotals(range.from, range.to);
  return (
    <Card title="¿Qué días gastas más?">
      <p className="text-sm text-muted">
        Gasto de cada día del {rangeLabel(range)}, en USD. Más claro, más gasto.
      </p>
      {days.every((d) => d.expensesUsd === 0) ? (
        <Empty>No hay gastos en este rango.</Empty>
      ) : (
        <SpendingCalendar key={`${range.from}-${range.to}`} days={days} range={range} />
      )}
    </Card>
  );
}
