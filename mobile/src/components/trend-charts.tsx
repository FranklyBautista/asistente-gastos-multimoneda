import { DashPathEffect, Paint } from "@shopify/react-native-skia";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CartesianChart, Line, Scatter, StackedBar } from "victory-native";

import { DataTable, hidden, useAxisFont } from "@/components/charts";
import { Text } from "@/components/text";
import { styles } from "@/components/ui";
import { compactUsd } from "@/lib/charts";
import { formatUsd } from "@/lib/format";
import {
  type CalendarCell,
  type CategoryStack,
  type ComparisonRow,
  calendarWeeks,
  heatLevel,
  monthLabel,
  monthTitle,
  OTHER,
  type Range,
  rangeMonths,
  type Trend,
  trendLabel,
  WEEKDAY_NAMES,
  WEEKDAYS,
  weekdayAverages,
} from "@/lib/trends";
import { chartColors, colors } from "@/theme";

/**
 * Gráficas de la Fase 16. Como las de charts.tsx, el lienzo va oculto a los lectores de
 * pantalla y cada una trae su tabla «Ver datos». Con dos series o más siempre hay leyenda
 * escrita, y ingresos/gastos se distinguen también por el trazo (continuo/punteado), no solo
 * por el color verde/rojo.
 */

type LegendItem = { label: string; color: string; dashed?: boolean; value?: string };

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <View style={local.legend} {...hidden}>
      {items.map((item) => (
        <View key={item.label} style={local.legendItem}>
          {item.dashed ? (
            <View style={[local.dash, { borderColor: item.color }]} />
          ) : (
            <View style={[local.swatch, { backgroundColor: item.color }]} />
          )}
          <Text style={styles.muted}>
            {item.label}
            {item.value ? (
              <Text style={{ color: colors.foreground, fontWeight: "700" }}> {item.value}</Text>
            ) : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ---- Tendencia: ingresos y gastos por mes (o por semana en rangos cortos) ----

export function TrendChart({ trend, range }: { trend: Trend; range: Range }) {
  const font = useAxisFont();
  // La línea une solo los periodos completos; un mes o semana a medias (el de hoy, o los que
  // corta el rango) va como punto hueco suelto, para que no parezca una caída.
  const data = trend.points.map((p, i) => ({
    i,
    income: p.partial ? null : p.incomeUsd,
    expenses: p.partial ? null : p.expensesUsd,
    incomePartial: p.partial ? p.incomeUsd : null,
    expensesPartial: p.partial ? p.expensesUsd : null,
  }));
  const partial = trend.points.some((p) => p.partial);
  const totalIncome = trend.points.reduce((s, p) => s + p.incomeUsd, 0);
  const totalExpenses = trend.points.reduce((s, p) => s + p.expensesUsd, 0);
  const axisLabel = (i: number) => {
    const p = trend.points[i];
    if (!p) return "";
    return trend.unit === "month" ? monthLabel(p.start) : trendLabel(p, "week", range);
  };
  return (
    <>
      <Legend
        items={[
          { label: "Ingresos", color: colors.positive, value: formatUsd(totalIncome) },
          { label: "Gastos", color: colors.danger, dashed: true, value: formatUsd(totalExpenses) },
        ]}
      />
      <View style={{ height: 220 }} {...hidden}>
        <CartesianChart
          data={data}
          xKey="i"
          yKeys={["income", "expenses", "incomePartial", "expensesPartial"]}
          domain={{ y: [0] }}
          domainPadding={{ left: 16, right: 16, top: 16 }}
          xAxis={{
            font,
            labelColor: colors.muted,
            lineColor: colors.line,
            tickCount: Math.min(data.length, 6),
            formatXLabel: (i) => axisLabel(Number(i)),
          }}
          yAxis={[
            {
              font,
              labelColor: colors.muted,
              lineColor: colors.line,
              tickCount: 4,
              formatYLabel: (v) => compactUsd(Number(v)),
            },
          ]}
          frame={{ lineWidth: 0 }}
        >
          {({ points }) => (
            <>
              <Line
                points={points.income}
                color={colors.positive}
                strokeWidth={2}
                curveType="linear"
              />
              <Scatter points={points.income} radius={4} color={colors.positive} />
              <Line
                points={points.expenses}
                color={colors.danger}
                strokeWidth={2}
                curveType="linear"
              >
                <DashPathEffect intervals={[6, 5]} />
              </Line>
              <Scatter points={points.expenses} radius={4} color={colors.danger} />
              <Scatter
                points={points.incomePartial}
                radius={4}
                color={colors.positive}
                style="stroke"
                strokeWidth={2}
              />
              <Scatter
                points={points.expensesPartial}
                radius={4}
                color={colors.danger}
                style="stroke"
                strokeWidth={2}
              />
            </>
          )}
        </CartesianChart>
      </View>
      {partial ? (
        <Text style={styles.faint}>
          Los puntos huecos son {trend.unit === "month" ? "meses" : "semanas"} a medias (el rango
          los corta o todavía no terminan), así que no se unen a la línea.
        </Text>
      ) : null}
      <DataTable
        headers={[trend.unit === "month" ? "Mes" : "Semana del", "Ingresos", "Gastos"]}
        rows={trend.points.map((p) => [
          trendLabel(p, trend.unit, range),
          formatUsd(p.incomeUsd),
          formatUsd(p.expensesUsd),
        ])}
      />
    </>
  );
}

// ---- Composición: gasto de cada mes por categoría (barras apiladas) ----

export function categoryColor(stack: CategoryStack, index: number): string {
  return stack.categories[index] === OTHER ? chartColors.other : chartColors.categories[index];
}

export function CategoryStackChart({ stack }: { stack: CategoryStack }) {
  const font = useAxisFont();
  const keys = stack.categories.map((_, i) => `c${i}`);
  const data = stack.months.map((m, i) => ({
    i,
    ...Object.fromEntries(keys.map((k, j) => [k, m.values[j]])),
  })) as ({ i: number } & Record<string, number>)[];
  const palette = stack.categories.map((_, i) => categoryColor(stack, i));
  return (
    <>
      <Legend items={stack.categories.map((label, i) => ({ label, color: palette[i] }))} />
      <View style={{ height: 240 }} {...hidden}>
        <CartesianChart
          data={data}
          xKey="i"
          yKeys={keys}
          // El eje va hasta el mes con más gasto total: sin esto se calcula con la categoría
          // más alta y las barras apiladas se salen por arriba.
          domain={{ y: [0, Math.max(...stack.months.map((m) => m.total), 1)] }}
          domainPadding={{ left: 24, right: 24, top: 12 }}
          xAxis={{
            font,
            labelColor: colors.muted,
            lineColor: colors.line,
            tickCount: Math.min(data.length, 6),
            formatXLabel: (i) => {
              const m = stack.months[Number(i)];
              return m ? monthLabel(m.month) : "";
            },
          }}
          yAxis={[
            {
              font,
              labelColor: colors.muted,
              lineColor: colors.line,
              tickCount: 4,
              formatYLabel: compactUsd,
            },
          ]}
          frame={{ lineWidth: 0 }}
        >
          {({ points, chartBounds }) => (
            <StackedBar
              points={keys.map((k) => points[k])}
              chartBounds={chartBounds}
              colors={palette}
              innerPadding={0.4}
              barOptions={({ isTop }) => ({
                roundedCorners: isTop ? { topLeft: 4, topRight: 4 } : undefined,
                // 2 px del color de la tarjeta entre segmentos, para separarlos sin depender
                // solo del color.
                children: <Paint style="stroke" strokeWidth={2} color={colors.surface} />,
              })}
            />
          )}
        </CartesianChart>
      </View>
      <DataTable
        headers={["Mes", ...stack.categories, "Total"]}
        rows={stack.months.map((m) => [
          monthLabel(m.month, true),
          ...m.values.map((v) => formatUsd(v)),
          formatUsd(m.total),
        ])}
      />
    </>
  );
}

// ---- Comparación: este periodo contra otro (barras agrupadas por categoría) ----

/**
 * Barras horizontales agrupadas: por cada categoría, la del periodo elegido (acento) encima de
 * la del periodo comparado (gris), sobre la misma escala. Horizontales para que los nombres de
 * las categorías se lean enteros en el teléfono.
 */
export function ComparisonBars({
  rows,
  currentLabel,
  previousLabel,
}: {
  rows: ComparisonRow[];
  currentLabel: string;
  previousLabel: string;
}) {
  const max = Math.max(...rows.flatMap((r) => [r.current, r.previous]), 0);
  const width = (v: number) =>
    `${max > 0 ? Math.max((v / max) * 100, v > 0 ? 1.5 : 0) : 0}%` as const;
  return (
    <>
      <Legend
        items={[
          { label: currentLabel, color: colors.accent },
          { label: previousLabel, color: chartColors.previous },
        ]}
      />
      <View style={{ gap: 14 }} {...hidden}>
        {rows.map((r) => (
          <View key={r.category} style={{ gap: 5 }}>
            <Text style={[styles.muted, { color: colors.foreground }]} numberOfLines={1}>
              {r.category}
            </Text>
            {[
              { value: r.current, color: colors.accent },
              { value: r.previous, color: chartColors.previous },
            ].map((bar, i) => (
              <View key={i} style={local.barRow}>
                <View style={local.barTrack}>
                  <View
                    style={[local.bar, { width: width(bar.value), backgroundColor: bar.color }]}
                  />
                </View>
                <Text style={[styles.faint, local.barValue]}>{formatUsd(bar.value)}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      <DataTable
        headers={["Categoría", currentLabel, previousLabel]}
        rows={rows.map((r) => [r.category, formatUsd(r.current), formatUsd(r.previous)])}
      />
    </>
  );
}

// ---- Calendario de calor ----

type DayDetail = { day: string; expensesUsd: number; expensesCount: number };

function dayLabel(day: string): string {
  const [, , d] = day.split("-").map(Number);
  const weekday = WEEKDAY_NAMES[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];
  return `${weekday} ${d}`;
}

function gastos(n: number): string {
  return n === 1 ? "1 gasto" : `${n} gastos`;
}

/**
 * Un mes a la vez en semanas de lunes a domingo; el color sale del día con más gasto de todo el
 * rango, así no cambia al pasar de mes. Cada día se puede tocar (y leer con TalkBack) para ver
 * cuánto se gastó. Debajo, el gasto promedio de cada día de la semana en todo el rango.
 */
export function SpendingCalendar({ days, range }: { days: DayDetail[]; range: Range }) {
  const months = rangeMonths(range);
  const [index, setIndex] = useState(months.length - 1);
  const [selected, setSelected] = useState<string | null>(null);
  const month = months[Math.min(index, months.length - 1)];
  const byDay = new Map(days.map((d) => [d.day, d]));
  const max = Math.max(...days.map((d) => d.expensesUsd), 0);
  const weeks = calendarWeeks(month, range);
  const detail = selected ? byDay.get(selected) : undefined;
  const averages = weekdayAverages(days);
  const maxAverage = Math.max(...averages.map((a) => a.averageUsd), 0);
  const top = averages.reduce(
    (best, a) => (a.averageUsd > best.averageUsd ? a : best),
    averages[0],
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={local.monthNav}>
        <NavButton
          label="Mes anterior"
          symbol="‹"
          disabled={index <= 0}
          onPress={() => {
            setIndex(index - 1);
            setSelected(null);
          }}
        />
        <Text style={[styles.subtitle, { fontSize: 15 }]} accessibilityRole="header">
          {monthTitle(month)}
        </Text>
        <NavButton
          label="Mes siguiente"
          symbol="›"
          disabled={index >= months.length - 1}
          onPress={() => {
            setIndex(index + 1);
            setSelected(null);
          }}
        />
      </View>

      <View style={{ gap: 4 }}>
        <View style={local.week} {...hidden}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={[styles.faint, local.weekday]}>
              {w}
            </Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={local.week}>
            {week.map((cell, i) => (
              <Cell
                key={cell?.day ?? `vacio-${w}-${i}`}
                cell={cell}
                detail={cell ? byDay.get(cell.day) : undefined}
                max={max}
                selected={cell?.day === selected}
                onPress={(day) => setSelected(day === selected ? null : day)}
              />
            ))}
          </View>
        ))}
      </View>

      <View style={local.scale} {...hidden}>
        <Text style={styles.faint}>Menos</Text>
        {chartColors.heat.map((c) => (
          <View key={c} style={[local.scaleCell, { backgroundColor: c }]} />
        ))}
        <Text style={styles.faint}>Más</Text>
      </View>

      <Text style={styles.body} accessibilityLiveRegion="polite">
        {detail
          ? `${dayLabel(detail.day)}: ${formatUsd(detail.expensesUsd)} en ${gastos(detail.expensesCount)}.`
          : "Toca un día para ver cuánto gastaste."}
      </Text>

      <View style={{ gap: 10 }}>
        <Text style={styles.label} accessibilityRole="header">
          Promedio por día de la semana
        </Text>
        {maxAverage > 0 ? (
          <Text style={styles.muted}>
            Gastas más los {WEEKDAY_NAMES[top.weekday]}: {formatUsd(top.averageUsd)} en promedio.
          </Text>
        ) : null}
        <View style={{ gap: 8 }} {...hidden}>
          {averages.map((a) => (
            <View key={a.weekday} style={local.barRow}>
              <Text style={[styles.faint, { width: 30 }]}>{WEEKDAYS[a.weekday]}</Text>
              <View style={local.barTrack}>
                <View
                  style={[
                    local.bar,
                    {
                      backgroundColor: colors.accent,
                      width: `${maxAverage > 0 ? (a.averageUsd / maxAverage) * 100 : 0}%`,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.faint, local.barValue]}>{formatUsd(a.averageUsd)}</Text>
            </View>
          ))}
        </View>
        <DataTable
          headers={["Día", "Promedio", "Veces en el rango"]}
          rows={averages.map((a) => [
            WEEKDAY_NAMES[a.weekday],
            formatUsd(a.averageUsd),
            String(a.days),
          ])}
        />
      </View>
    </View>
  );
}

function Cell({
  cell,
  detail,
  max,
  selected,
  onPress,
}: {
  cell: CalendarCell;
  detail: DayDetail | undefined;
  max: number;
  selected: boolean;
  onPress: (day: string) => void;
}) {
  if (!cell) return <View style={local.cell} />;
  const day = Number(cell.day.slice(8));
  if (!cell.inRange) {
    return (
      <View style={[local.cell, local.outside]} {...hidden}>
        <Text style={[styles.faint, local.cellText, { opacity: 0.5 }]}>{day}</Text>
      </View>
    );
  }
  const usd = detail?.expensesUsd ?? 0;
  const level = heatLevel(usd, max);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${dayLabel(cell.day)}: ${formatUsd(usd)}`}
      onPress={() => onPress(cell.day)}
      style={[
        local.cell,
        { backgroundColor: chartColors.heat[level] },
        selected && { borderColor: colors.accent, borderWidth: 2 },
      ]}
    >
      <Text
        style={[
          local.cellText,
          { color: level >= 3 ? colors.onAccent : colors.foreground, fontWeight: "600" },
        ]}
      >
        {day}
      </Text>
    </Pressable>
  );
}

function NavButton({
  label,
  symbol,
  disabled,
  onPress,
}: {
  label: string;
  symbol: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[local.nav, disabled && { opacity: 0.3 }]}
    >
      <Text style={{ color: colors.foreground, fontSize: 22, fontWeight: "700" }}>{symbol}</Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  dash: { width: 16, borderTopWidth: 2, borderStyle: "dashed" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    backgroundColor: colors.chip,
    overflow: "hidden",
  },
  bar: { height: 10, borderRadius: 999 },
  barValue: { minWidth: 72, textAlign: "right" },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nav: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.chip,
  },
  week: { flexDirection: "row", gap: 4 },
  weekday: { flex: 1, textAlign: "center" },
  cell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  outside: { borderWidth: 1, borderColor: colors.line },
  cellText: { fontSize: 12 },
  scale: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-end" },
  scaleCell: { width: 14, height: 14, borderRadius: 4 },
});
