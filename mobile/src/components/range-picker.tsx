import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Chip, styles } from "@/components/ui";
import {
  RANGE_PRESETS,
  type Range,
  type RangePreset,
  rangeLabel,
  validateRange,
} from "@/lib/trends";
import { colors, radius } from "@/theme";

export type RangeChoice = RangePreset | "personalizado";

/** `YYYY-MM-DD` ↔ Date a mediodía local, para que el selector no corra el día por la zona. */
function toDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

function fromDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Rango de fechas de la pantalla Gráficas: atajos en chips y «Personalizado» con el selector de
 * fecha nativo de Android. Un rango elegido a mano se revisa con validateRange antes de
 * aplicarlo; si no pasa, se queda el anterior y se muestra el motivo.
 */
export function RangePicker({
  choice,
  range,
  today,
  firstDay,
  error,
  onChoice,
  onCustom,
}: {
  choice: RangeChoice;
  range: Range;
  today: string;
  firstDay: string | null;
  error: string | null;
  onChoice: (choice: RangeChoice) => void;
  onCustom: (range: Range | null, error: string | null) => void;
}) {
  function pick(edge: "from" | "to") {
    DateTimePickerAndroid.open({
      value: toDate(range[edge]),
      mode: "date",
      maximumDate: toDate(today),
      minimumDate: firstDay ? toDate(firstDay) : undefined,
      title: edge === "from" ? "Desde" : "Hasta",
      onChange: (event, date) => {
        if (event.type !== "set" || !date) return;
        const next = { ...range, [edge]: fromDate(date) };
        const check = validateRange(next.from, next.to, today, firstDay);
        onCustom(check.ok ? check.range : null, check.ok ? null : check.error);
      },
    });
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={local.chips} accessibilityLabel="Rango de fechas">
        {(Object.keys(RANGE_PRESETS) as RangePreset[]).map((p) => (
          <Chip
            key={p}
            label={RANGE_PRESETS[p]}
            selected={choice === p}
            onPress={() => onChoice(p)}
          />
        ))}
        <Chip
          label="Personalizado"
          selected={choice === "personalizado"}
          onPress={() => onChoice("personalizado")}
        />
      </View>
      {choice === "personalizado" ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <DateButton label="Desde" day={range.from} onPress={() => pick("from")} />
          <DateButton label="Hasta" day={range.to} onPress={() => pick("to")} />
        </View>
      ) : (
        <Text style={styles.faint}>{rangeLabel(range)}</Text>
      )}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function DateButton({ label, day, onPress }: { label: string; day: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${rangeLabel({ from: day, to: day })}. Cambiar`}
      onPress={onPress}
      style={({ pressed }) => [local.date, pressed && { opacity: 0.7 }]}
    >
      <Text style={styles.faint}>{label}</Text>
      <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700" }}>
        {rangeLabel({ from: day, to: day })}
      </Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  date: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.row,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
  },
});
