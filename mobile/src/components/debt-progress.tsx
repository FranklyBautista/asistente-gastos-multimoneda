import { StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { styles } from "@/components/ui";
import { debtProgress } from "@/lib/entry";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";
import type { DebtRow } from "@/lib/queries";
import { colors } from "@/theme";

/**
 * Cuánto va pagado (o cobrado) de una deuda: barra y «Pagado 10,00 de 20,00 USD · 50 %». Lo que
 * te cobran es plata que entra y va en verde; lo que pagas, en el color claro de la app; una
 * deuda liquidada queda atenuada.
 */
export function DebtProgressBar({ debt }: { debt: DebtRow }) {
  const { paid, pct } = debtProgress(debt.amount, debt.remaining);
  const done = debt.status === "settled";
  const verb = debt.direction === "i_owe" ? "Pagado" : "Cobrado";
  const fill = done
    ? colors.faint
    : debt.direction === "owed_to_me"
      ? colors.positive
      : colors.accent;
  const text = `${verb} ${formatAmount(paid, debt.currency)} de ${formatAmount(debt.amount, debt.currency)} ${CURRENCY_LABELS[debt.currency]}`;
  return (
    <View
      style={{ gap: 6 }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${text}, ${pct} %`}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
    >
      <View style={bar.track}>
        <View style={[bar.fill, { width: `${pct}%`, backgroundColor: fill }]} />
      </View>
      <Text style={styles.faint}>
        {text} · {pct} %
      </Text>
    </View>
  );
}

const bar = StyleSheet.create({
  track: { height: 8, borderRadius: 999, backgroundColor: colors.chip, overflow: "hidden" },
  fill: { height: 8, borderRadius: 999 },
});
