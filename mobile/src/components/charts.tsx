import { matchFont, useFont } from "@shopify/react-native-skia";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Bar, CartesianChart, Line } from "victory-native";

import { Text } from "@/components/text";
import { styles } from "@/components/ui";
import { compactUsd, shortDay } from "@/lib/charts";
import { formatRate, formatUsd } from "@/lib/format";
import { colors, fontFiles } from "@/theme";

/**
 * Gráficas de una sola serie, como la web (web/src/components/charts.tsx): un solo color
 * (--chart-mark), sin leyenda porque el título dice qué se muestra y texto en tonos neutros.
 * El lienzo de Skia va oculto a los lectores de pantalla: la tabla «Ver datos» es la
 * alternativa accesible.
 */
const MARK = colors.accent;
const GRID = colors.line;
const INK = colors.muted;

// Skia no ve las fuentes de expo-font: carga su propio .ttf (Plus Jakarta Sans 500) y, mientras
// llega, dibuja los ejes con la del sistema.
const systemFont = matchFont({
  fontFamily: Platform.select({ ios: "Helvetica", default: "sans-serif" }),
  fontSize: 11,
});
const AXIS_FILE = fontFiles.find((f) => f.weight === 500)!.path;

export function useAxisFont() {
  return useFont(AXIS_FILE, 11) ?? systemFont;
}

export const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/** Barras horizontales con View: la categoría a la izquierda y el monto a la derecha. */
export function CategoryBars({ data }: { data: { category: string; totalUsd: number }[] }) {
  const max = Math.max(...data.map((d) => d.totalUsd), 0);
  return (
    <View style={{ gap: 10 }} {...hidden}>
      {data.map((d) => (
        <View key={d.category} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Text style={[styles.muted, { flexShrink: 1 }]} numberOfLines={1}>
              {d.category}
            </Text>
            <Text style={[styles.muted, { color: colors.foreground, fontWeight: "700" }]}>
              {formatUsd(d.totalUsd)}
            </Text>
          </View>
          <View style={local.track}>
            <View style={[local.fill, { width: `${max > 0 ? (d.totalUsd / max) * 100 : 0}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * Lo que entró frente a lo que se gastó: dos barras sobre la misma escala. Cada barra lleva
 * su nombre y su monto al lado, así el color (blanco/rojo como en Inicio) no es lo único que
 * las distingue.
 */
export function IncomeVsExpenses({
  incomeUsd,
  expensesUsd,
}: {
  incomeUsd: number;
  expensesUsd: number;
}) {
  const max = Math.max(incomeUsd, expensesUsd, 0);
  const rows = [
    { label: "Ingresos", usd: incomeUsd, color: colors.positive },
    { label: "Gastos", usd: expensesUsd, color: colors.danger },
  ];
  return (
    <View style={{ gap: 14 }} {...hidden}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Text style={styles.muted}>{r.label}</Text>
            <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "800" }}>
              {formatUsd(r.usd)}
            </Text>
          </View>
          <View style={local.track}>
            <View
              style={[
                local.fill,
                {
                  backgroundColor: r.color,
                  // Un mínimo visible para que un monto chico no desaparezca.
                  width: `${max > 0 ? Math.max((r.usd / max) * 100, r.usd > 0 ? 2 : 0) : 0}%`,
                },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

export function WeeklyChart({ data }: { data: { weekStart: string; expensesUsd: number }[] }) {
  const points = data.map((w, i) => ({ i, usd: w.expensesUsd }));
  const font = useAxisFont();
  return (
    <View style={{ height: 220 }} {...hidden}>
      <CartesianChart
        data={points}
        xKey="i"
        yKeys={["usd"]}
        domainPadding={{ left: 14, right: 14, top: 12 }}
        domain={{ y: [0] }}
        xAxis={{
          font,
          labelColor: INK,
          lineColor: GRID,
          tickCount: 4,
          formatXLabel: (i) => (data[Number(i)] ? shortDay(data[Number(i)].weekStart) : ""),
        }}
        yAxis={[{ font, labelColor: INK, lineColor: GRID, tickCount: 4, formatYLabel: compactUsd }]}
        frame={{ lineWidth: 0 }}
      >
        {({ points: p, chartBounds }) => (
          <Bar
            points={p.usd}
            chartBounds={chartBounds}
            color={MARK}
            innerPadding={0.35}
            roundedCorners={{ topLeft: 6, topRight: 6 }}
          />
        )}
      </CartesianChart>
    </View>
  );
}

export function BolivarChart({ data }: { data: { day: string; bsPerUsd: number }[] }) {
  const points = data.map((d, i) => ({ i, bs: d.bsPerUsd }));
  const font = useAxisFont();
  return (
    <View style={{ height: 220 }} {...hidden}>
      <CartesianChart
        data={points}
        xKey="i"
        yKeys={["bs"]}
        domainPadding={{ top: 12, bottom: 12, right: 8 }}
        xAxis={{
          font,
          labelColor: INK,
          lineColor: GRID,
          tickCount: 3,
          formatXLabel: (i) => (data[Number(i)] ? shortDay(data[Number(i)].day) : ""),
        }}
        yAxis={[
          {
            font,
            labelColor: INK,
            lineColor: GRID,
            tickCount: 4,
            formatYLabel: (v) => formatRate(Number(v), 0),
          },
        ]}
        frame={{ lineWidth: 0 }}
      >
        {({ points: p }) => (
          <Line
            points={p.bs}
            color={MARK}
            strokeWidth={2.5}
            strokeCap="round"
            strokeJoin="round"
            curveType="monotoneX"
          />
        )}
      </CartesianChart>
    </View>
  );
}

/** La alternativa textual de cada gráfica: una tabla que se abre con «Ver datos». */
export function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        hitSlop={8}
      >
        <Text style={[styles.label, { color: colors.accent }]}>
          {open ? "Ocultar datos" : "Ver datos"}
        </Text>
      </Pressable>
      {open ? (
        <View>
          <View style={local.row}>
            {headers.map((h, i) => (
              <Text key={h} style={[styles.faint, i === 0 ? local.first : local.cell]}>
                {h}
              </Text>
            ))}
          </View>
          {rows.map(([first, ...rest]) => (
            <View key={first} style={[local.row, local.divider]} accessible>
              <Text style={[styles.muted, local.first]}>{first}</Text>
              {rest.map((value, i) => (
                <Text
                  key={i}
                  style={[
                    styles.muted,
                    local.cell,
                    { color: colors.foreground, fontWeight: "700" },
                  ]}
                >
                  {value}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const local = StyleSheet.create({
  track: { height: 10, borderRadius: 999, backgroundColor: colors.chip, overflow: "hidden" },
  fill: { height: 10, borderRadius: 999, backgroundColor: MARK },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, gap: 10 },
  first: { flex: 1.4 },
  cell: { flex: 1, textAlign: "right" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: GRID },
});
