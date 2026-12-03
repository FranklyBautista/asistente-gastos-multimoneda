import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";

import { Text } from "@/components/text";
import { Card, styles } from "@/components/ui";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";
import type { BalanceAround } from "@/lib/queries";
import { colors } from "@/theme";

/**
 * El apartado «Saldo en Bs» del detalle de un movimiento: cuánto había de esa moneda justo
 * antes y cuánto quedó, con todas las cuentas de la moneda (como en Inicio).
 */
export function BalanceAroundCard({ balance }: { balance: BalanceAround }) {
  const label = CURRENCY_LABELS[balance.currency];
  const before = formatAmount(balance.before, balance.currency);
  const after = formatAmount(balance.after, balance.currency);
  return (
    <Card style={{ gap: 8, padding: 14 }}>
      <Text style={styles.label}>Saldo en {label}</Text>
      <View
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}
        accessible
        accessibilityLabel={`Saldo en ${label}: antes ${before}, después ${after}`}
      >
        <View style={{ gap: 2 }}>
          <Text style={styles.faint}>Antes</Text>
          <Text style={[styles.body, { color: colors.muted, fontWeight: "700" }]}>{before}</Text>
        </View>
        <Ionicons name="arrow-forward" size={18} color={colors.faint} />
        <View style={{ gap: 2 }}>
          <Text style={styles.faint}>Después</Text>
          <Text style={[styles.body, { fontWeight: "800" }]}>
            {after} <Text style={styles.muted}>{label}</Text>
          </Text>
        </View>
      </View>
      <Text style={styles.faint}>Todas tus cuentas en {label}, con lo anotado hasta hoy.</Text>
    </Card>
  );
}
