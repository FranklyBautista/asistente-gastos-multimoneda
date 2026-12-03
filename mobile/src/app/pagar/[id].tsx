import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";

import { DebtProgressBar } from "@/components/debt-progress";
import { AmountField, FormError, Group, RateWarning } from "@/components/entry-form";
import { Text } from "@/components/text";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorState,
  LinkBanner,
  Loading,
  styles,
} from "@/components/ui";
import { parseAmount } from "@/lib/edit";
import { ENTRY_ERRORS, entryErrorMessage, staleRateWarning } from "@/lib/entry";
import { CURRENCY_LABELS, formatAmount, formatDateTime } from "@/lib/format";
import { useLinkedUser } from "@/lib/hooks";
import {
  type Account,
  type Balance,
  type DebtPayment,
  type DebtRow,
  deleteEntry,
  getAccounts,
  getBalances,
  getDebtPayments,
  getDebts,
  payDebt,
} from "@/lib/queries";
import { colors } from "@/theme";

/**
 * Pagar (o cobrar) una deuda con pay_debt; borrar sus pagos y anularla con delete_entry si se
 * anotaron por error.
 * Como en el bot: sin cuenta solo baja la deuda; con cuenta también se anota el movimiento, y
 * si la cuenta es de otra moneda se pide lo entregado en esa moneda (ADR 0019).
 */
export default function PayDebtScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useLinkedUser();
  const linked = Boolean(user.data);
  const debts = useQuery({ queryKey: ["debts"], queryFn: getDebts, enabled: linked });
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: getAccounts, enabled: linked });
  const balances = useQuery({ queryKey: ["balances"], queryFn: getBalances, enabled: linked });
  const needed = [debts, accounts];

  const debt = debts.data?.find((d) => d.id === id);
  let body;
  if (user.isPending || (linked && needed.some((q) => q.isPending))) body = <Loading />;
  else if (user.isError || needed.some((q) => q.isError)) {
    body = <ErrorState onRetry={() => [user, ...needed].forEach((q) => void q.refetch())} />;
  } else if (!user.data) body = <LinkBanner />;
  else if (!debt) body = <Empty>Esa deuda ya no existe o se anuló.</Empty>;
  else {
    body = (
      <>
        <DebtSummary debt={debt} />
        {debt.status === "settled" ? (
          <Text style={styles.muted}>Esta deuda ya está saldada.</Text>
        ) : (
          <PayForm debt={debt} accounts={accounts.data ?? []} balances={balances.data} />
        )}
        <Payments debt={debt} timeZone={user.data.timezone} />
        {/* Con pagos no se anula (debt_has_payments): solo se ofrece sin ninguno. */}
        {debt.status === "open" ? <CancelDebt debt={debt} /> : null}
      </>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {body}
    </ScrollView>
  );
}

function money(amount: number, debt: DebtRow) {
  return `${formatAmount(amount, debt.currency)} ${CURRENCY_LABELS[debt.currency]}`;
}

function DebtSummary({ debt }: { debt: DebtRow }) {
  const who =
    debt.direction === "i_owe"
      ? `Le debes ${money(debt.amount, debt)} a ${debt.counterparty}`
      : `${debt.counterparty} te debe ${money(debt.amount, debt)}`;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.subtitle}>{who}</Text>
      {debt.description ? <Text style={styles.muted}>{debt.description}</Text> : null}
      <DebtProgressBar debt={debt} />
      {debt.status === "partial" ? (
        <Text style={{ color: colors.warn, fontWeight: "700" }}>
          Quedan {money(debt.remaining, debt)}
        </Text>
      ) : null}
    </Card>
  );
}

function PayForm({
  debt,
  accounts,
  balances,
}: {
  debt: DebtRow;
  accounts: Account[];
  balances: Balance[] | undefined;
}) {
  const queryClient = useQueryClient();
  const [amountText, setAmountText] = useState(String(debt.remaining).replace(".", ","));
  // Por defecto, una cuenta de la moneda de la deuda: así el movimiento queda anotado.
  const [accountId, setAccountId] = useState<string | null>(
    accounts.find((a) => a.currency === debt.currency)?.id ?? null,
  );
  const [paidText, setPaidText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const account = accounts.find((a) => a.id === accountId);
  const otherCurrency = account && account.currency !== debt.currency ? account.currency : null;
  const iOwe = debt.direction === "i_owe";

  async function save() {
    const amount = parseAmount(amountText);
    if (amount === null) return setError(ENTRY_ERRORS.invalid_amount);
    if (amount > debt.remaining) return setError(ENTRY_ERRORS.payment_exceeds_remaining);
    let paidAmount: number | undefined;
    if (otherCurrency) {
      const paid = parseAmount(paidText);
      if (paid === null) return setError(ENTRY_ERRORS.invalid_paid_amount);
      paidAmount = paid;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await payDebt({
        debtId: debt.id,
        amount,
        accountId: account?.id,
        paidAmount,
      });
      await queryClient.invalidateQueries();
      router.back();
      Alert.alert(
        iOwe ? "Pago guardado" : "Cobro guardado",
        result.settled ? "La deuda quedó saldada." : `Quedan ${money(result.remaining, debt)}.`,
      );
    } catch (e) {
      setError(entryErrorMessage(e instanceof Error ? e.message : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 18 }}>
      <AmountField
        label={`${iOwe ? "Pagas" : "Te pagan"} (${CURRENCY_LABELS[debt.currency]})`}
        value={amountText}
        onChange={setAmountText}
        testID="pagar-monto"
      />
      <Group title={iOwe ? "¿De qué cuenta salió?" : "¿A qué cuenta entró?"}>
        <Chip
          label="Sin movimiento"
          selected={accountId === null}
          onPress={() => setAccountId(null)}
        />
        {accounts.map((a) => (
          <Chip
            key={a.id}
            label={a.name}
            selected={accountId === a.id}
            onPress={() => setAccountId(a.id)}
          />
        ))}
      </Group>
      {otherCurrency ? (
        <AmountField
          label={`${iOwe ? "Entregaste" : "Recibiste"} en ${CURRENCY_LABELS[otherCurrency]}`}
          value={paidText}
          onChange={setPaidText}
          testID="pagar-entregado"
        />
      ) : null}
      {account ? <RateWarning text={staleRateWarning(balances, account.currency)} /> : null}
      <FormError error={error} />
      <Button
        label={busy ? "Guardando…" : iOwe ? "Guardar pago" : "Guardar cobro"}
        onPress={save}
        disabled={busy}
      />
      <Text style={[styles.faint, { textAlign: "center" }]}>
        {account
          ? `Se anota también un ${iOwe ? "gasto en «pago de deudas»" : "ingreso en «cobro de deudas»"} en ${account.name}.`
          : "Sin movimiento: la deuda baja, pero tus saldos no cambian (se pagó por otra vía)."}
      </Text>
    </View>
  );
}

/**
 * Los pagos de la deuda, cada uno con «Borrar» por si se anotó por error: delete_entry borra el
 * pago y su movimiento juntos, y la deuda vuelve a quedar pendiente por ese monto.
 */
function Payments({ debt, timeZone }: { debt: DebtRow; timeZone: string }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const payments = useQuery({
    queryKey: ["debt-payments", debt.id],
    queryFn: () => getDebtPayments(debt.id),
  });
  if (!payments.data?.length) return null;
  const iOwe = debt.direction === "i_owe";

  function confirm(p: DebtPayment) {
    const what = `${formatAmount(p.amount, p.currency)} ${CURRENCY_LABELS[p.currency]}`;
    Alert.alert(
      iOwe ? "¿Borrar este pago?" : "¿Borrar este cobro?",
      p.withMovement
        ? `${what}. La deuda vuelve a subir y se borra también su movimiento.`
        : `${what}. La deuda vuelve a subir.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Borrar",
          style: "destructive",
          onPress: async () => {
            setError(null);
            try {
              await deleteEntry("debt_payment", p.id);
              await queryClient.invalidateQueries();
            } catch (e) {
              setError(entryErrorMessage(e instanceof Error ? e.message : undefined));
            }
          },
        },
      ],
    );
  }

  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <Text style={styles.subtitle} accessibilityRole="header">
        {iOwe ? "Pagos" : "Cobros"}
      </Text>
      {payments.data.map((p) => (
        <View key={p.id} style={[styles.row, { flexDirection: "row", alignItems: "center" }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.body, { fontWeight: "700" }]}>
              {formatAmount(p.amount, p.currency)} {CURRENCY_LABELS[p.currency]}
              {p.paidAmount !== null && p.paidCurrency ? (
                <Text style={styles.muted}>
                  {" "}
                  · {formatAmount(p.paidAmount, p.paidCurrency)} {CURRENCY_LABELS[p.paidCurrency]}
                </Text>
              ) : null}
            </Text>
            <Text style={styles.faint}>
              {formatDateTime(p.paidAt, timeZone)}
              {p.withMovement ? "" : " · sin movimiento"}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Borrar ${iOwe ? "pago" : "cobro"} de ${formatAmount(p.amount, p.currency)} ${CURRENCY_LABELS[p.currency]}`}
            hitSlop={8}
            onPress={() => confirm(p)}
            style={styles.iconButton}
          >
            <Ionicons name="trash-outline" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <FormError error={error} />
    </View>
  );
}

/** Anular una deuda anotada por error; con pagos la base lo impide (debt_has_payments). */
function CancelDebt({ debt }: { debt: DebtRow }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    Alert.alert("¿Anular esta deuda?", "Desaparece de la lista. No se puede deshacer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Anular",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteEntry("debt", debt.id);
            await queryClient.invalidateQueries();
            router.back();
          } catch (e) {
            setError(entryErrorMessage(e instanceof Error ? e.message : undefined));
          }
        },
      },
    ]);
  }

  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <FormError error={error} />
      <Button label="Anular deuda" variant="ghost" onPress={confirm} />
    </View>
  );
}
