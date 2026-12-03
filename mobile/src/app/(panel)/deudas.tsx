import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { DebtProgressBar } from "@/components/debt-progress";
import { Text } from "@/components/text";
import { Card, Empty, ErrorState, LinkBanner, Loading, Screen, styles } from "@/components/ui";
import { CURRENCY_LABELS, formatAmount, formatDateTime } from "@/lib/format";
import { useLinkedUser } from "@/lib/hooks";
import { type DebtRow, type DebtTotal, getDebtTotals, getDebts } from "@/lib/queries";
import { colors } from "@/theme";

/**
 * Pendientes arriba y liquidadas tachadas al final, desde debt_balances. Un toque abre la deuda
 * para pagarla o anularla (pagar/[id], Fase 14).
 */
export default function DebtsScreen() {
  const user = useLinkedUser();
  const debts = useQuery({ queryKey: ["debts"], queryFn: getDebts, enabled: Boolean(user.data) });
  // Los totales salen de la base sobre todas las deudas; la lista trae como mucho 500.
  const totals = useQuery({
    queryKey: ["debts", "totals"],
    queryFn: getDebtTotals,
    enabled: Boolean(user.data),
  });
  const refresh = () =>
    void (user.data ? Promise.all([debts.refetch(), totals.refetch()]) : user.refetch());

  let body;
  if (user.isPending || (user.data && (debts.isPending || totals.isPending))) body = <Loading />;
  else if (user.isError || debts.isError || totals.isError) body = <ErrorState onRetry={refresh} />;
  else if (!user.data) body = <LinkBanner />;
  else if (!debts.data?.length) {
    body = (
      <Empty>
        Sin deudas. Anota una con el botón + o en Telegram: «le debo 20 dólares a Miguel».
      </Empty>
    );
  } else {
    const pending = debts.data.filter((d) => d.status !== "settled");
    const settled = debts.data.filter((d) => d.status === "settled");
    body = (
      <>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Totals title="Debes" rows={totals.data!.filter((t) => t.direction === "i_owe")} />
          <Totals
            title="Te deben"
            rows={totals.data!.filter((t) => t.direction === "owed_to_me")}
          />
        </View>
        <View style={{ gap: 10 }}>
          {[...pending, ...settled].map((d) => (
            <DebtItem key={d.id} d={d} timeZone={user.data!.timezone} />
          ))}
        </View>
      </>
    );
  }

  return (
    <Screen
      title="Deudas"
      refreshing={debts.isRefetching || totals.isRefetching}
      onRefresh={refresh}
    >
      {body}
    </Screen>
  );
}

/** Lo pendiente por moneda: cada deuda sigue en su moneda original, sin convertir. */
function Totals({ title, rows }: { title: string; rows: DebtTotal[] }) {
  const byCurrency = new Map<DebtTotal["currency"], number>();
  for (const t of rows) byCurrency.set(t.currency, (byCurrency.get(t.currency) ?? 0) + t.remaining);
  return (
    <Card style={{ flex: 1, gap: 4, padding: 14 }}>
      <Text style={styles.muted}>{title}</Text>
      {byCurrency.size === 0 ? (
        <Text style={styles.faint}>Nada pendiente.</Text>
      ) : (
        [...byCurrency].map(([c, amount]) => (
          <Text key={c} style={[styles.body, { fontSize: 18, fontWeight: "800" }]}>
            {formatAmount(amount, c)} <Text style={styles.muted}>{CURRENCY_LABELS[c]}</Text>
          </Text>
        ))
      )}
    </Card>
  );
}

function DebtItem({ d, timeZone }: { d: DebtRow; timeZone: string }) {
  const done = d.status === "settled";
  const money = `${formatAmount(d.amount, d.currency)} ${CURRENCY_LABELS[d.currency]}`;
  const who =
    d.direction === "i_owe"
      ? `Le debes ${money} a ${d.counterparty}`
      : `${d.counterparty} te debe ${money}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? `${who}, liquidada` : who}
      accessibilityHint={done ? "Abre la deuda" : "Abre la deuda para pagarla o anularla"}
      onPress={() => router.push({ pathname: "/pagar/[id]", params: { id: d.id } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <Text
        style={[
          styles.body,
          { fontWeight: "700" },
          done && { color: colors.muted, textDecorationLine: "line-through" },
        ]}
      >
        {who}
      </Text>
      {d.description ? <Text style={styles.muted}>{d.description}</Text> : null}
      <DebtProgressBar debt={d} />
      {/* Con letra grande, el dato de la derecha baja a la línea siguiente en vez de salirse. */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          columnGap: 12,
        }}
      >
        <Text style={styles.faint}>{formatDateTime(d.incurredAt, timeZone)}</Text>
        <Text style={{ color: done ? colors.faint : colors.warn, fontSize: 12, fontWeight: "700" }}>
          {done
            ? "Liquidada"
            : d.status === "partial"
              ? `Quedan ${formatAmount(d.remaining, d.currency)}`
              : "Pendiente"}
        </Text>
      </View>
    </Pressable>
  );
}
