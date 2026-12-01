import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";

import { BalanceOrbit, groupByCurrency } from "@/components/balance-orbit";
import { AccountCard } from "@/components/currency";
import { BudgetsCard, RunwayCard } from "@/components/habits";
import { Text } from "@/components/text";
import { ErrorState, LinkBanner, Loading, Screen, styles } from "@/components/ui";
import { formatMonth, formatUsd, localToday, RATE_SOURCE_LABELS } from "@/lib/format";
import { daysLeftInMonth, runway } from "@/lib/habits";
import { useLinkedUser } from "@/lib/hooks";
import { formatAge } from "@/lib/inicio-cache";
import {
  type Balance,
  type BudgetRow,
  getBalances,
  getBudgets,
  getPeriodTotals,
  getSpendingPace,
} from "@/lib/queries";
import { colors, radius } from "@/theme";

/** Saldos por cuenta, consolidado en USD y el mes en curso, como el Inicio de la web. */
export default function HomeScreen() {
  const user = useLinkedUser();
  const linked = Boolean(user.data);
  const today = user.data ? localToday(user.data.timezone) : "";
  const balances = useQuery({ queryKey: ["balances"], queryFn: getBalances, enabled: linked });
  const month = useQuery({
    queryKey: ["month", today],
    queryFn: () => getPeriodTotals(`${today.slice(0, 8)}01`, today),
    enabled: linked,
  });
  const budgets = useQuery({ queryKey: ["budgets", today], queryFn: getBudgets, enabled: linked });
  const pace = useQuery({ queryKey: ["pace", today], queryFn: getSpendingPace, enabled: linked });

  const queries = [balances, month, budgets, pace];
  const refreshing = user.isRefetching || queries.some((q) => q.isRefetching);
  function refresh() {
    void user.refetch();
    if (linked) for (const q of queries) void q.refetch();
  }

  // Lo guardado en el llavero (inicio-cache.ts) se sigue mostrando aunque la red falle: el
  // error solo tapa la pantalla cuando no hay nada que mostrar.
  const outdated = [user, ...queries].filter((q) => q.isRefetchError);

  let body;
  if (user.isPending) body = <Loading />;
  else if (user.data === undefined) body = <ErrorState onRetry={refresh} />;
  else if (!user.data) body = <LinkBanner />;
  else if (balances.isPending) body = <Loading />;
  else if (!balances.data) body = <ErrorState onRetry={refresh} />;
  else {
    body = (
      <>
        {outdated.length > 0 ? (
          <OfflineNotice updatedAt={Math.min(...outdated.map((q) => q.dataUpdatedAt))} />
        ) : null}
        <Overview
          balances={balances.data}
          month={month.data}
          vesSource={user.data.vesRateSource}
          pace={pace.data}
          budgets={budgets.data}
          today={today}
        />
      </>
    );
  }

  return (
    <Screen
      title="Tus finanzas"
      subtitle={user.data?.displayName ? `Hola, ${user.data.displayName}` : undefined}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {body}
    </Screen>
  );
}

function Overview({
  balances,
  month,
  vesSource,
  pace,
  budgets,
  today,
}: {
  balances: Balance[];
  month: { incomeUsd: number; expensesUsd: number } | undefined;
  vesSource: string;
  pace: { windowDays: number | null; expensesUsd: number } | undefined;
  budgets: BudgetRow[] | undefined;
  today: string;
}) {
  // Igual que la web: suma de los equivalentes que ya calculó la vista account_balances_usd.
  const totalUsd = balances.reduce((sum, b) => sum + (b.balanceUsd ?? 0), 0);
  const unpriced = balances.filter((b) => b.balanceUsd === null && b.balance !== 0);
  const stale = [...new Set(balances.filter((b) => b.rateStale).map((b) => b.rateSource ?? ""))];
  // Si tu fuente del Bs no tiene un dato reciente, la base usa otra, igual que el bot.
  const replaced = balances.find((b) => b.rateReplaced !== null && b.rateSource !== null);
  const groups = groupByCurrency(balances);

  return (
    <>
      <BalanceOrbit groups={groups} totalUsd={totalUsd} />
      <Text style={[styles.faint, { textAlign: "center" }]}>
        Toca una moneda para ver su saldo y sus movimientos. Los Bs con tu fuente:{" "}
        {RATE_SOURCE_LABELS[vesSource] ?? vesSource}.
      </Text>
      {unpriced.length > 0 ? (
        <Text style={stat.alert}>
          Sin tasa todavía para {unpriced.map((b) => b.name).join(", ")}: no suma al total.
        </Text>
      ) : null}
      {stale.length > 0 ? (
        <Text style={stat.alert}>
          Tasa vieja (más de 6 horas): {stale.map((s) => RATE_SOURCE_LABELS[s] ?? s).join(", ")}.
        </Text>
      ) : null}
      {replaced ? (
        <Text style={[styles.muted, { textAlign: "center" }]}>
          Tu tasa del bolívar ({RATE_SOURCE_LABELS[vesSource] ?? vesSource}) no tiene un dato
          reciente: los Bs se valoran con{" "}
          {RATE_SOURCE_LABELS[replaced.rateSource ?? ""] ?? replaced.rateSource}, como en el bot.
        </Text>
      ) : null}
      {month ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <MonthStat
            label={`Ingresos de ${formatMonth(today)}`}
            value={formatUsd(month.incomeUsd)}
            color={colors.positive}
          />
          <MonthStat
            label={`Gastos de ${formatMonth(today)}`}
            value={formatUsd(month.expensesUsd)}
            color={colors.danger}
          />
        </View>
      ) : null}

      {pace ? <RunwayCard result={runway(totalUsd, pace.expensesUsd, pace.windowDays)} /> : null}
      {budgets ? <BudgetsCard rows={budgets} daysLeft={daysLeftInMonth(today)} /> : null}

      <Text style={styles.subtitle} accessibilityRole="header">
        Tus cuentas
      </Text>
      <View style={{ gap: 10 }}>
        {balances.map((b) => (
          <AccountCard key={b.accountId} b={b} totalUsd={totalUsd} />
        ))}
      </View>
    </>
  );
}

/** Aviso discreto cuando la red falló y lo que se ve es lo guardado; con datos frescos no sale. */
function OfflineNotice({ updatedAt }: { updatedAt: number }) {
  const age = formatAge(updatedAt);
  return (
    <View
      style={stat.offline}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={`Sin conexión. Se muestran los datos guardados de hace ${age}.`}
    >
      <Ionicons name="cloud-offline-outline" size={16} color={colors.warn} />
      <Text style={stat.offlineText}>Sin conexión · datos de hace {age}</Text>
    </View>
  );
}

function MonthStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={stat.box}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={{ color, fontSize: 16, fontWeight: "800" }}>{value}</Text>
    </View>
  );
}

const stat = StyleSheet.create({
  box: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.row,
    padding: 14,
    gap: 2,
  },
  alert: { color: colors.warn, fontSize: 13, fontWeight: "700" },
  offline: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  offlineText: { color: colors.warn, fontSize: 13, fontWeight: "600" },
});
