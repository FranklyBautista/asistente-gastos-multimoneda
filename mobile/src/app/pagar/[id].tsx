import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";

import { DebtProgressBar } from "@/components/debt-progress";
import {
  Avatar,
  debtTitle,
  debtTone,
  MetaChip,
  Pill,
  statusLabel,
  Tip,
} from "@/components/debt-ui";
import { FormError, Group, RateWarning } from "@/components/entry-form";
import { Text, TextInput } from "@/components/text";
import { Button, Chip, Empty, ErrorState, LinkBanner, Loading, styles } from "@/components/ui";
import { parseAmount } from "@/lib/edit";
import { debtProgress, ENTRY_ERRORS, entryErrorMessage, staleRateWarning } from "@/lib/entry";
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
import { colors, radius } from "@/theme";

/**
 * Detalle de una deuda: cuánto queda, registrar un abono o el pago completo con pay_debt, el
 * historial de pagos (cada uno se puede borrar con delete_entry si se anotó por error) y anular
 * la deuda mientras no tenga pagos.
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
    const iOwe = debt.direction === "i_owe";
    body = (
      <>
        <DebtSummary debt={debt} timeZone={user.data.timezone} />
        {debt.status === "settled" ? (
          <Text style={styles.muted}>Esta deuda ya está saldada.</Text>
        ) : (
          <PayForm debt={debt} accounts={accounts.data ?? []} balances={balances.data} />
        )}
        <Payments debt={debt} timeZone={user.data.timezone} />
        {/* Con pagos no se anula (debt_has_payments): solo se ofrece sin ninguno. */}
        {debt.status === "open" ? <CancelDebt debt={debt} /> : null}
        <Tip>
          {iOwe
            ? `También puedes escribirle al bot: «le pagué 20 dólares a ${debt.counterparty}».`
            : `También puedes escribirle al bot: «${debt.counterparty} me pagó 20 dólares».`}
        </Tip>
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

/** Cabecera de la deuda: con quién, cuánto queda, el avance y sus datos. */
function DebtSummary({ debt, timeZone }: { debt: DebtRow; timeZone: string }) {
  const tone = debtTone(debt);
  const iOwe = debt.direction === "i_owe";
  const done = debt.status === "settled";
  return (
    <View style={[styles.card, { gap: 16, borderColor: tone.ring }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={debt.counterparty} tone={tone} size={48} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.body, { fontWeight: "700" }]}>
            {iOwe ? `Le debes a ${debt.counterparty}` : `${debt.counterparty} te debe`}
          </Text>
          <Pill label={done ? statusLabel(debt) : iOwe ? "Pendiente" : "Por cobrar"} tone={tone} />
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={styles.muted}>{debtTitle(debt)}</Text>
        <Text
          accessibilityRole="header"
          style={{ color: colors.foreground, fontSize: 28, fontWeight: "800", letterSpacing: -0.5 }}
        >
          {done ? (iOwe ? "Saldada" : "Cobrada") : `Quedan ${money(debt.remaining, debt)}`}
        </Text>
        <Text style={styles.faint}>Monto original: {money(debt.amount, debt)}</Text>
      </View>
      <DebtProgressBar debt={debt} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <MetaChip icon="calendar-outline">{formatDateTime(debt.incurredAt, timeZone)}</MetaChip>
        <MetaChip icon="document-text-outline">{debt.description ?? "Sin descripción"}</MetaChip>
        <MetaChip icon="cash-outline">Moneda: {CURRENCY_LABELS[debt.currency]}</MetaChip>
      </View>
    </View>
  );
}

/** El monto con la coma de la app: 10.5 → «10,5». */
function amountText(amount: number) {
  return String(amount).replace(".", ",");
}

/** La mitad de lo que queda, redondeada a los decimales de la moneda (COP no lleva). */
function half(debt: DebtRow) {
  const digits = debt.currency === "COP" ? 0 : 2;
  const factor = 10 ** digits;
  return Math.round((debt.remaining / 2) * factor) / factor;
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
  const [amount, setAmount] = useState(amountText(debt.remaining));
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
  const label = `${iOwe ? "Pagas" : "Te pagan"} (${CURRENCY_LABELS[debt.currency]})`;
  const halfAmount = half(debt);

  async function save() {
    const value = parseAmount(amount);
    if (value === null) return setError(ENTRY_ERRORS.invalid_amount);
    if (value > debt.remaining) return setError(ENTRY_ERRORS.payment_exceeds_remaining);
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
        amount: value,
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
    <View style={{ gap: 16 }}>
      <View style={{ gap: 2 }}>
        <Text style={styles.subtitle} accessibilityRole="header">
          {iOwe ? "Registrar abono o pago" : "Registrar cobro"}
        </Text>
        <Text style={styles.muted}>Saldo pendiente: {money(debt.remaining, debt)}</Text>
      </View>

      <View style={{ gap: 10 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 64,
            borderRadius: radius.row,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            paddingHorizontal: 18,
          }}
        >
          <TextInput
            accessibilityLabel={label}
            testID="pagar-monto"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor={colors.faint}
            style={{
              flex: 1,
              color: colors.foreground,
              fontSize: 28,
              fontWeight: "800",
              paddingVertical: 10,
            }}
          />
          <Text style={[styles.muted, { fontSize: 15, fontWeight: "700" }]}>
            {CURRENCY_LABELS[debt.currency]}
          </Text>
        </View>
        {/* Atajos: la mitad y todo lo que queda. */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {halfAmount > 0 && halfAmount < debt.remaining ? (
            <Chip
              label={`Mitad: ${formatAmount(halfAmount, debt.currency)}`}
              selected={parseAmount(amount) === halfAmount}
              onPress={() => setAmount(amountText(halfAmount))}
            />
          ) : null}
          <Chip
            label={`${iOwe ? "Liquidar" : "Todo"}: ${formatAmount(debt.remaining, debt.currency)}`}
            selected={parseAmount(amount) === debt.remaining}
            onPress={() => setAmount(amountText(debt.remaining))}
          />
        </View>
      </View>

      <Group title={iOwe ? "¿De qué cuenta salió el dinero?" : "¿A qué cuenta entró el dinero?"}>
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
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>
            {`${iOwe ? "Entregaste" : "Recibiste"} en ${CURRENCY_LABELS[otherCurrency]}`}
          </Text>
          <TextInput
            accessibilityLabel={`${iOwe ? "Entregaste" : "Recibiste"} en ${CURRENCY_LABELS[otherCurrency]}`}
            testID="pagar-entregado"
            value={paidText}
            onChangeText={setPaidText}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor={colors.faint}
            style={[styles.input, { fontSize: 22, fontWeight: "800" }]}
          />
        </View>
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
 * El historial de pagos de la deuda, cada uno con «Borrar» por si se anotó por error:
 * delete_entry borra el pago y su movimiento juntos, y la deuda vuelve a quedar pendiente por
 * ese monto. Al pie, lo pagado y lo que falta.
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
  const kind = iOwe ? "pago" : "cobro";
  const { paid, pct } = debtProgress(debt.amount, debt.remaining);

  function confirm(p: DebtPayment) {
    const what = `${formatAmount(p.amount, p.currency)} ${CURRENCY_LABELS[p.currency]}`;
    Alert.alert(
      `¿Borrar este ${kind}?`,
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
        Historial de {iOwe ? "pagos" : "cobros"} ({payments.data.length})
      </Text>
      {payments.data.map((p) => (
        <View
          key={p.id}
          style={[styles.row, { flexDirection: "row", alignItems: "center", gap: 12 }]}
        >
          <Ionicons name="checkmark-circle" size={24} color={colors.positive} />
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
            accessibilityLabel={`Borrar ${kind} de ${formatAmount(p.amount, p.currency)} ${CURRENCY_LABELS[p.currency]}`}
            hitSlop={8}
            onPress={() => confirm(p)}
            style={styles.iconButton}
          >
            <Ionicons name="trash-outline" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <View style={[styles.card, { flexDirection: "row", padding: 14 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.faint}>Total {iOwe ? "pagado" : "cobrado"}</Text>
          <Text style={[styles.body, { fontWeight: "800" }]}>{money(paid, debt)}</Text>
          <Text style={styles.faint}>{pct} %</Text>
        </View>
        <View style={{ width: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.faint}>Falta</Text>
          <Text style={[styles.body, { fontWeight: "800" }]}>{money(debt.remaining, debt)}</Text>
          <Text style={styles.faint}>{100 - pct} %</Text>
        </View>
      </View>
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
