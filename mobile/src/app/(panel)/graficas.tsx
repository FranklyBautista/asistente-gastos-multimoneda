import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";

import {
  BolivarChart,
  CategoryBars,
  DataTable,
  IncomeVsExpenses,
  WeeklyChart,
} from "@/components/charts";
import { RangePicker, type RangeChoice } from "@/components/range-picker";
import { Text } from "@/components/text";
import {
  CategoryStackChart,
  ComparisonBars,
  SpendingCalendar,
  TrendChart,
} from "@/components/trend-charts";
import {
  Card,
  Chip,
  Empty,
  ErrorState,
  LinkBanner,
  Loading,
  Screen,
  styles,
} from "@/components/ui";
import { BOLIVAR_DAYS, bolivarChange, bolivarSeries, bolivarVerdict, WEEKS } from "@/lib/charts";
import {
  formatAmount,
  formatDay,
  formatPercent,
  formatRate,
  formatUsd,
  localToday,
  RATE_SOURCE_LABELS,
} from "@/lib/format";
import { useLinkedUser } from "@/lib/hooks";
import {
  type AllTimeTotals,
  getAllTimeTotals,
  getBalances,
  getBolivarRates,
  getDailyTotals,
  getSpendingByCategory,
  getSpendingByMonthCategory,
  getSpendingByWeek,
} from "@/lib/queries";
import {
  categoryStack,
  COMPARE_MODES,
  type CompareMode,
  comparisonRange,
  comparisonRows,
  percentChange,
  presetRange,
  type Range,
  rangeLabel,
  trend,
  validateRange,
} from "@/lib/trends";

const TABS = {
  resumen: "Resumen",
  tendencia: "Tendencia",
  comparar: "Comparar",
  calendario: "Calendario",
} as const;
type Tab = keyof typeof TABS;

/**
 * Gráficas en cuatro pestañas que comparten un rango de fechas (Fase 16): el resumen de siempre,
 * la tendencia por mes, la comparación con otro periodo y el calendario de calor. Cada consulta
 * se pide solo en la pestaña que la muestra.
 */
export default function ChartsScreen() {
  const user = useLinkedUser();
  const linked = Boolean(user.data);
  const timeZone = user.data?.timezone ?? "America/Caracas";
  const today = localToday(timeZone);

  const [tab, setTab] = useState<Tab>("resumen");
  const [choice, setChoice] = useState<RangeChoice>("mes");
  const [custom, setCustom] = useState<Range | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<CompareMode>("anterior");

  const allTime = useQuery({
    queryKey: ["all-time-totals", timeZone],
    queryFn: () => getAllTimeTotals(timeZone),
    enabled: linked,
  });
  const firstDay = allTime.data?.firstDay ?? null;

  // El rango efectivo: el atajo (o el personalizado) recortado al primer movimiento.
  const raw =
    choice === "personalizado" && custom
      ? custom
      : presetRange(choice === "personalizado" ? "mes" : choice, today);
  const checked = validateRange(raw.from, raw.to, today, firstDay);
  const range = checked.ok ? checked.range : presetRange("mes", today);
  const previous = comparisonRange(range, compareMode);

  const on = (t: Tab) => linked && tab === t;
  const categories = useQuery({
    queryKey: ["spending-by-category", range.from, range.to],
    queryFn: () => getSpendingByCategory(range.from, range.to),
    enabled: on("resumen") || on("comparar"),
  });
  const previousCategories = useQuery({
    queryKey: ["spending-by-category", previous.from, previous.to],
    queryFn: () => getSpendingByCategory(previous.from, previous.to),
    enabled: on("comparar"),
  });
  const weeks = useQuery({
    queryKey: ["spending-by-week", WEEKS],
    queryFn: () => getSpendingByWeek(WEEKS),
    enabled: on("resumen"),
  });
  const bolivar = useQuery({
    queryKey: ["bolivar-rates", BOLIVAR_DAYS],
    queryFn: () => getBolivarRates(BOLIVAR_DAYS),
    enabled: on("resumen"),
  });
  const balances = useQuery({
    queryKey: ["balances"],
    queryFn: getBalances,
    enabled: on("resumen"),
  });
  const daily = useQuery({
    queryKey: ["daily-totals", range.from, range.to],
    queryFn: () => getDailyTotals(range.from, range.to),
    enabled: on("tendencia") || on("calendario"),
  });
  const monthCategories = useQuery({
    queryKey: ["spending-by-month-category", range.from, range.to],
    queryFn: () => getSpendingByMonthCategory(range.from, range.to),
    enabled: on("tendencia"),
  });

  // Al refrescar solo se piden de nuevo las consultas de la pestaña visible: refetch() ignora
  // `enabled` y traería las demás también.
  const visible: UseQueryResult[] = [allTime];
  if (tab === "resumen") visible.push(categories, weeks, bolivar, balances);
  if (tab === "tendencia") visible.push(daily, monthCategories);
  if (tab === "comparar") visible.push(categories, previousCategories);
  if (tab === "calendario") visible.push(daily);
  const refreshing = user.isRefetching || visible.some((q) => q.isRefetching);
  function refresh() {
    void user.refetch();
    if (linked) for (const q of visible) void q.refetch();
  }

  function choose(next: RangeChoice) {
    setRangeError(null);
    if (next === "personalizado" && !custom) setCustom(range);
    setChoice(next);
  }

  let body;
  if (user.isPending) body = <Loading />;
  else if (user.isError) body = <ErrorState onRetry={refresh} />;
  else if (!user.data) body = <LinkBanner />;
  else {
    body = (
      <>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} accessibilityLabel="Vista">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Chip key={t} label={TABS[t]} selected={tab === t} onPress={() => setTab(t)} />
          ))}
        </View>
        <Card style={{ gap: 10 }}>
          <RangePicker
            choice={choice}
            range={range}
            today={today}
            firstDay={firstDay}
            error={rangeError}
            onChoice={choose}
            onCustom={(next, error) => {
              setRangeError(error);
              if (next) setCustom(next);
            }}
          />
        </Card>

        {tab === "resumen" ? (
          <Summary
            allTime={allTime}
            categories={categories}
            weeks={weeks}
            bolivar={bolivar}
            balances={balances}
            range={range}
          />
        ) : null}

        {tab === "tendencia" ? (
          <>
            <Card style={{ gap: 14 }}>
              <Text style={styles.subtitle} accessibilityRole="header">
                Ingresos y gastos
              </Text>
              <Body query={daily}>
                {(days) => {
                  const t = trend(days, range);
                  if (days.every((d) => d.incomeUsd === 0 && d.expensesUsd === 0)) {
                    return <Empty>No hay movimientos en este rango.</Empty>;
                  }
                  return (
                    <>
                      <Text style={styles.muted}>
                        {t.unit === "month" ? "Por mes" : "Por semana (de lunes a domingo)"}, del{" "}
                        {rangeLabel(range)}, en USD al momento de cada movimiento.
                      </Text>
                      <TrendChart trend={t} range={range} />
                    </>
                  );
                }}
              </Body>
            </Card>
            <Card style={{ gap: 14 }}>
              <Text style={styles.subtitle} accessibilityRole="header">
                Gasto por mes y categoría
              </Text>
              <Body query={monthCategories}>
                {(rows) => {
                  const stack = categoryStack(rows, range);
                  if (stack.categories.length === 0) {
                    return <Empty>No hay gastos en este rango.</Empty>;
                  }
                  return (
                    <>
                      <Text style={styles.muted}>
                        Las 5 categorías con más gasto del rango; el resto va junto en «otras
                        categorías».
                      </Text>
                      <CategoryStackChart stack={stack} />
                    </>
                  );
                }}
              </Body>
            </Card>
          </>
        ) : null}

        {tab === "comparar" ? (
          <Card style={{ gap: 14 }}>
            <Text style={styles.subtitle} accessibilityRole="header">
              Comparar con otro periodo
            </Text>
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              accessibilityLabel="Comparar con"
            >
              {(Object.keys(COMPARE_MODES) as CompareMode[]).map((m) => (
                <Chip
                  key={m}
                  label={COMPARE_MODES[m]}
                  selected={compareMode === m}
                  onPress={() => setCompareMode(m)}
                />
              ))}
            </View>
            <Text style={styles.muted}>
              {rangeLabel(range)} contra {rangeLabel(previous)}, a la misma altura.
            </Text>
            <Body query={categories}>
              {(current) => (
                <Body query={previousCategories}>
                  {(before) => (
                    <Comparison
                      current={current}
                      before={before}
                      range={range}
                      previous={previous}
                    />
                  )}
                </Body>
              )}
            </Body>
          </Card>
        ) : null}

        {tab === "calendario" ? (
          <Card style={{ gap: 14 }}>
            <Text style={styles.subtitle} accessibilityRole="header">
              ¿Qué días gastas más?
            </Text>
            <Text style={styles.muted}>
              Gasto de cada día del {rangeLabel(range)}, en USD. Más claro, más gasto.
            </Text>
            <Body query={daily}>
              {(days) =>
                days.every((d) => d.expensesUsd === 0) ? (
                  <Empty>No hay gastos en este rango.</Empty>
                ) : (
                  <SpendingCalendar key={`${range.from}-${range.to}`} days={days} range={range} />
                )
              }
            </Body>
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <Screen title="Gráficas" refreshing={refreshing} onRefresh={refresh}>
      {body}
    </Screen>
  );
}

/** Cargando, error con reintento o el contenido con los datos. */
function Body<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => React.ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

function Comparison({
  current,
  before,
  range,
  previous,
}: {
  current: { category: string; totalUsd: number }[];
  before: { category: string; totalUsd: number }[];
  range: Range;
  previous: Range;
}) {
  if (current.length === 0 && before.length === 0) {
    return <Empty>No hay gastos en ninguno de los dos periodos.</Empty>;
  }
  if (before.length === 0) {
    return (
      <Empty>{`No hay gastos entre ${rangeLabel(previous)}, así que no hay con qué comparar.`}</Empty>
    );
  }
  const now = current.reduce((s, c) => s + c.totalUsd, 0);
  const then = before.reduce((s, c) => s + c.totalUsd, 0);
  const change = percentChange(now, then);
  const pct = change === null ? "" : `${formatPercent(Math.abs(change)).replace("+", "")}`;
  const verdict =
    change === null || change === 0
      ? "Gastaste lo mismo."
      : `Gastaste un ${pct} ${change > 0 ? "más" : "menos"}.`;
  return (
    <>
      <Text style={styles.body}>
        {formatUsd(now)} frente a {formatUsd(then)}. {verdict}
      </Text>
      <ComparisonBars
        rows={comparisonRows(current, before)}
        currentLabel={rangeLabel(range)}
        previousLabel={rangeLabel(previous)}
      />
    </>
  );
}

function Summary({
  allTime,
  categories,
  weeks,
  bolivar,
  balances,
  range,
}: {
  allTime: UseQueryResult<AllTimeTotals | null>;
  categories: UseQueryResult<{ category: string; totalUsd: number }[]>;
  weeks: UseQueryResult<{ weekStart: string; expensesUsd: number }[]>;
  bolivar: UseQueryResult<{ day: string; source: string; usdPerUnit: number }[]>;
  balances: UseQueryResult<{ currency: string; balance: number }[]>;
  range: Range;
}) {
  return (
    <>
      <Card style={{ gap: 14 }}>
        <Text style={styles.subtitle} accessibilityRole="header">
          Ingresos y gastos desde el inicio
        </Text>
        <Body query={allTime}>
          {(totals) =>
            totals ? <AllTime totals={totals} /> : <Empty>Todavía no tienes movimientos.</Empty>
          }
        </Body>
      </Card>

      <Card style={{ gap: 14 }}>
        <Text style={styles.subtitle} accessibilityRole="header">
          Gasto por categoría
        </Text>
        <Body query={categories}>
          {(data) =>
            data.length === 0 ? (
              <Empty>No hay gastos en este rango.</Empty>
            ) : (
              <>
                <Text style={styles.muted}>
                  Del {rangeLabel(range)}, en USD al momento de cada gasto · total{" "}
                  <Text style={{ color: styles.body.color, fontWeight: "700" }}>
                    {formatUsd(data.reduce((sum, c) => sum + c.totalUsd, 0))}
                  </Text>
                </Text>
                <CategoryBars data={data} />
                <DataTable
                  headers={["Categoría", "Gasto (USD)"]}
                  rows={data.map((c) => [c.category, formatUsd(c.totalUsd)])}
                />
              </>
            )
          }
        </Body>
      </Card>

      <Card style={{ gap: 14 }}>
        <Text style={styles.subtitle} accessibilityRole="header">
          Gasto por semana
        </Text>
        <Text style={styles.muted}>Últimas {WEEKS} semanas (de lunes a domingo), en USD.</Text>
        <Body query={weeks}>
          {(data) => (
            <>
              <WeeklyChart data={data} />
              <DataTable
                headers={["Semana del", "Gasto (USD)"]}
                rows={data.map((w) => [formatDay(w.weekStart, "medium"), formatUsd(w.expensesUsd)])}
              />
            </>
          )}
        </Body>
      </Card>

      <Card style={{ gap: 14 }}>
        <Text style={styles.subtitle} accessibilityRole="header">
          Poder adquisitivo del bolívar
        </Text>
        <Body query={bolivar}>
          {(rates) => (
            <Bolivar
              rates={rates}
              vesBalance={(balances.data ?? [])
                .filter((b) => b.currency === "VES")
                .reduce((sum, b) => sum + b.balance, 0)}
            />
          )}
        </Body>
      </Card>
    </>
  );
}

function AllTime({ totals }: { totals: AllTimeTotals }) {
  const { firstDay, incomeUsd, expensesUsd } = totals;
  const verdict =
    incomeUsd > 0
      ? `Has gastado el ${Math.round((expensesUsd / incomeUsd) * 100)} % de lo que te entró.`
      : "Todavía no has anotado ingresos.";
  return (
    <>
      <Text style={styles.muted}>
        Desde tu primer movimiento, el {formatDay(firstDay, "medium")}, en USD al momento de cada
        uno.
      </Text>
      <IncomeVsExpenses incomeUsd={incomeUsd} expensesUsd={expensesUsd} />
      <Text style={styles.body}>{verdict}</Text>
      <DataTable
        headers={["Total", "USD"]}
        rows={[
          ["Ingresos", formatUsd(incomeUsd)],
          ["Gastos", formatUsd(expensesUsd)],
        ]}
      />
    </>
  );
}

function Bolivar({
  rates,
  vesBalance,
}: {
  rates: { day: string; source: string; usdPerUnit: number }[];
  vesBalance: number;
}) {
  const first = rates.at(0);
  const last = rates.at(-1);
  if (!first || !last)
    return <Empty>Todavía no hay tasas del bolívar guardadas con tu fuente.</Empty>;
  const series = bolivarSeries(rates);
  const change = bolivarChange(first.usdPerUnit, last.usdPerUnit);
  return (
    <>
      <Text style={styles.muted}>
        Bs por cada USD con la tasa {RATE_SOURCE_LABELS[last.source] ?? last.source}, desde el{" "}
        {formatDay(first.day, "medium")}. Si la línea sube, cada bolívar compra menos dólares.
      </Text>
      <Text style={[styles.title, { fontSize: 28 }]}>{formatPercent(change)}</Text>
      <Text style={styles.body}>
        {bolivarVerdict(change)}
        {vesBalance > 0
          ? ` Tu saldo de ${formatAmount(vesBalance, "VES")} Bs valía ${formatUsd(
              vesBalance * first.usdPerUnit,
            )} y hoy vale ${formatUsd(vesBalance * last.usdPerUnit)}.`
          : ""}
      </Text>
      <BolivarChart data={series} />
      <DataTable
        headers={["Día", "Bs por 1 USD"]}
        rows={series.map((r) => [formatDay(r.day, "medium"), formatRate(r.bsPerUsd)])}
      />
    </>
  );
}
