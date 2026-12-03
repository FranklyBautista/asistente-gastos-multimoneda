import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Pressable, View } from "react-native";

import { Text } from "@/components/text";
import { Card, Empty, ErrorState, LinkBanner, Loading, Screen, styles } from "@/components/ui";
import {
  CURRENCY_LABELS,
  formatAmount,
  formatDateTime,
  formatPercent,
  formatRate,
} from "@/lib/format";
import { entryErrorMessage } from "@/lib/entry";
import { useLinkedUser } from "@/lib/hooks";
import { deleteEntry, type ExchangeRow, getExchangeStats, getExchanges } from "@/lib/queries";
import { colors } from "@/theme";

/**
 * Historial de exchange_history: tasa efectiva contra la de referencia y el promedio. Un toque
 * ofrece borrar el cambio si se anotó por error (delete_entry, Fase 14).
 */
export default function ExchangesScreen() {
  const user = useLinkedUser();
  const exchanges = useQuery({
    queryKey: ["exchanges"],
    queryFn: getExchanges,
    enabled: Boolean(user.data),
  });
  // El promedio sale de la base sobre todos los cambios; la lista trae los últimos 200.
  const stats = useQuery({
    queryKey: ["exchanges", "stats"],
    queryFn: getExchangeStats,
    enabled: Boolean(user.data),
  });
  const refresh = () =>
    void (user.data ? Promise.all([exchanges.refetch(), stats.refetch()]) : user.refetch());

  let body;
  if (user.isPending || (user.data && (exchanges.isPending || stats.isPending))) body = <Loading />;
  else if (user.isError || exchanges.isError || stats.isError)
    body = <ErrorState onRetry={refresh} />;
  else if (!user.data) body = <LinkBanner />;
  else if (!exchanges.data?.length) {
    body = (
      <Empty>
        Todavía no hay cambios. Anota uno con el botón + o en Telegram: «cambié 50 usdt a bs a 985».
      </Empty>
    );
  } else {
    const average = stats.data!.average;
    body = (
      <>
        {average !== null ? (
          <Card style={{ gap: 4, borderColor: average >= 0 ? colors.positive : colors.line }}>
            <Text style={styles.muted}>Diferencia promedio contra la tasa de referencia</Text>
            <Text style={[styles.title, { color: average >= 0 ? colors.positive : colors.danger }]}>
              {formatPercent(average)}
            </Text>
          </Card>
        ) : null}
        <View style={{ gap: 10 }}>
          {exchanges.data.map((e) => (
            <ExchangeItem key={e.id} e={e} timeZone={user.data!.timezone} />
          ))}
        </View>
      </>
    );
  }

  return (
    <Screen
      title="Cambios"
      refreshing={exchanges.isRefetching || stats.isRefetching}
      onRefresh={refresh}
    >
      {body}
    </Screen>
  );
}

function ExchangeItem({ e, timeZone }: { e: ExchangeRow; timeZone: string }) {
  const queryClient = useQueryClient();
  const diff = e.differencePct;
  const summary = `${formatAmount(e.fromAmount, e.fromCurrency)} ${CURRENCY_LABELS[e.fromCurrency]} → ${formatAmount(e.toAmount, e.toCurrency)} ${CURRENCY_LABELS[e.toCurrency]}`;

  function confirmDelete() {
    Alert.alert("¿Borrar este cambio?", `${summary}. Sale de tus saldos y del historial.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEntry("exchange", e.id);
            await queryClient.invalidateQueries();
          } catch (error) {
            Alert.alert(
              "No se pudo borrar",
              entryErrorMessage(error instanceof Error ? error.message : undefined),
            );
          }
        },
      },
    ]);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Ofrece borrar el cambio"
      onPress={confirmDelete}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.body, { fontWeight: "700" }]}>
        {formatAmount(e.fromAmount, e.fromCurrency)} {CURRENCY_LABELS[e.fromCurrency]} →{" "}
        {formatAmount(e.toAmount, e.toCurrency)} {CURRENCY_LABELS[e.toCurrency]}
      </Text>
      <Text style={styles.muted}>
        Tasa {formatRate(e.effectiveRate)}
        {e.referenceRate !== null ? ` · referencia ${formatRate(e.referenceRate)}` : ""}
      </Text>
      {/* Con letra grande, el dato de la derecha baja a la línea siguiente en vez de salirse. */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          columnGap: 12,
        }}
      >
        <Text style={styles.faint}>{formatDateTime(e.occurredAt, timeZone)}</Text>
        {diff !== null ? (
          <Text style={{ color: diff >= 0 ? colors.positive : colors.danger, fontWeight: "700" }}>
            {formatPercent(diff)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
