import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, View } from "react-native";

import {
  AccountPicker,
  AmountField,
  DayPicker,
  FormError,
  Group,
  RateWarning,
  TextField,
} from "@/components/entry-form";
import { Text } from "@/components/text";
import { Button, Chip, Empty, ErrorState, LinkBanner, Loading, styles } from "@/components/ui";
import { categoryOptions, parseAmount, pickCategory } from "@/lib/edit";
import {
  type DayOption,
  entryErrorMessage,
  ENTRY_ERRORS,
  isEntryType,
  occurredAt,
  staleRateWarning,
} from "@/lib/entry";
import {
  CURRENCIES,
  CURRENCY_LABELS,
  type Currency,
  formatPercent,
  formatRate,
  type Kind,
} from "@/lib/format";
import { useLinkedUser } from "@/lib/hooks";
import {
  type Account,
  type Balance,
  type Category,
  createDebt,
  createExchange,
  createTransaction,
  type DebtRow,
  getAccounts,
  getBalances,
  getCategories,
  type LinkedUser,
} from "@/lib/queries";
import { colors } from "@/theme";

/**
 * Registro manual (Fase 14): gasto, ingreso, cambio o deuda sin pasar por el bot, con los RPC
 * create_*. La base valida, convierte con la tasa del bot y responde con un código de error si
 * algo no cuadra (entry.ts lo traduce).
 */
export default function NewEntryScreen() {
  const { tipo } = useLocalSearchParams<{ tipo: string }>();
  const user = useLinkedUser();
  const linked = Boolean(user.data);
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: getAccounts, enabled: linked });
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
    enabled: linked,
    staleTime: Infinity,
  });
  // La misma consulta que Inicio: trae la fecha de la tasa de cada moneda para el aviso.
  const balances = useQuery({ queryKey: ["balances"], queryFn: getBalances, enabled: linked });
  const needed = [accounts, categories];

  let body;
  if (!isEntryType(tipo)) body = <Empty>No se reconoce qué se quiere anotar.</Empty>;
  else if (user.isPending || (linked && needed.some((q) => q.isPending))) body = <Loading />;
  else if (user.isError || needed.some((q) => q.isError)) {
    body = <ErrorState onRetry={() => [user, ...needed].forEach((q) => void q.refetch())} />;
  } else if (!user.data) body = <LinkBanner />;
  else {
    const common = {
      user: user.data,
      accounts: accounts.data ?? [],
      balances: balances.data,
    };
    if (tipo === "gasto" || tipo === "ingreso") {
      body = (
        <TransactionForm
          {...common}
          kind={tipo === "gasto" ? "expense" : "income"}
          categories={categories.data ?? []}
        />
      );
    } else if (tipo === "cambio") body = <ExchangeForm {...common} />;
    else body = <DebtForm {...common} categories={categories.data ?? []} />;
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

type FormProps = { user: LinkedUser; accounts: Account[]; balances: Balance[] | undefined };

/** La cuenta de la moneda por defecto del usuario, o la primera. */
function defaultAccount(accounts: Account[], currency: Currency): string | undefined {
  return (accounts.find((a) => a.currency === currency) ?? accounts[0])?.id;
}

/** Guardar, recargar todo lo que depende de los saldos y volver; el error queda en el formulario. */
function useSave() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(write: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await write();
      // Cambian saldos, totales del mes, topes, colchón, listas y deudas: se recarga todo.
      await queryClient.invalidateQueries();
      router.back();
    } catch (e) {
      setError(entryErrorMessage(e instanceof Error ? e.message : undefined));
    } finally {
      setBusy(false);
    }
  }
  return { error, setError, busy, run };
}

function useDay(timeZone: string) {
  const [option, setOption] = useState<DayOption>("hoy");
  const [other, setOther] = useState("");
  return {
    picker: <DayPicker option={option} onOption={setOption} other={other} onOther={setOther} />,
    resolve: () => occurredAt(option, other, timeZone),
  };
}

function TransactionForm({
  user,
  accounts,
  balances,
  kind,
  categories,
}: FormProps & { kind: Kind; categories: Category[] }) {
  const [amountText, setAmountText] = useState("");
  const [accountId, setAccountId] = useState(defaultAccount(accounts, user.defaultCurrency));
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [concept, setConcept] = useState("");
  const day = useDay(user.timezone);
  const { error, setError, busy, run } = useSave();

  const account = accounts.find((a) => a.id === accountId);
  // Sin las de deudas: esos movimientos van con su pago, desde la deuda.
  const options = categoryOptions(categories, kind, null);
  const category = pickCategory(options, categoryId);

  function save() {
    const amount = parseAmount(amountText);
    if (amount === null) return setError(ENTRY_ERRORS.invalid_amount);
    if (!account) return setError(ENTRY_ERRORS.account_not_found);
    if (!category) return setError(ENTRY_ERRORS.category_mismatch);
    if (!concept.trim()) return setError(ENTRY_ERRORS.missing_concept);
    const when = day.resolve();
    if (!when.ok) return setError(when.error);
    void run(async () => {
      await createTransaction({
        kind,
        amount,
        accountId: account.id,
        categoryId: category,
        description: concept,
        occurredAt: when.occurredAt,
      });
    });
  }

  return (
    <View style={{ gap: 18 }}>
      <AccountPicker accounts={accounts} selected={accountId} onSelect={setAccountId} />
      {account ? (
        <>
          <AmountField
            label={`Monto en ${CURRENCY_LABELS[account.currency]}`}
            value={amountText}
            onChange={setAmountText}
            testID="nuevo-monto"
          />
          <RateWarning text={staleRateWarning(balances, account.currency)} />
        </>
      ) : null}
      <TextField
        label="Concepto"
        value={concept}
        onChange={setConcept}
        placeholder={kind === "expense" ? "almuerzo, pasaje, mercado…" : "sueldo, venta, regalo…"}
        testID="nuevo-concepto"
      />
      <Group title="Categoría">
        {options.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            selected={category === c.id}
            onPress={() => setCategoryId(c.id)}
          />
        ))}
      </Group>
      {day.picker}
      <FormError error={error} />
      <Button
        label={busy ? "Guardando…" : kind === "expense" ? "Guardar gasto" : "Guardar ingreso"}
        onPress={save}
        disabled={busy}
      />
      <Text style={[styles.faint, { textAlign: "center" }]}>
        El equivalente en USD se calcula con la tasa de ahora, como en el bot, aunque la fecha sea
        de otro día.
      </Text>
    </View>
  );
}

function ExchangeForm({ user, accounts, balances }: FormProps) {
  const [fromId, setFromId] = useState(defaultAccount(accounts, user.defaultCurrency));
  const [toId, setToId] = useState<string | undefined>();
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const day = useDay(user.timezone);
  const { error, setError, busy, run } = useSave();

  const from = accounts.find((a) => a.id === fromId);
  // La cuenta de destino no puede ser de la misma moneda (same_currency).
  const to = accounts.find((a) => a.id === toId && a.currency !== from?.currency);
  const warnings = [from, to]
    .map((a) => (a ? staleRateWarning(balances, a.currency) : null))
    .filter((w): w is string => w !== null);

  function save() {
    if (!from || !to) return setError("Elige la cuenta de la que sale y la que recibe.");
    const fromAmount = parseAmount(fromText);
    const toAmount = parseAmount(toText);
    if (fromAmount === null || toAmount === null) return setError(ENTRY_ERRORS.invalid_amount);
    const when = day.resolve();
    if (!when.ok) return setError(when.error);
    void run(async () => {
      const saved = await createExchange({
        fromAccountId: from.id,
        toAccountId: to.id,
        fromAmount,
        toAmount,
        occurredAt: when.occurredAt,
      });
      const rate = `Tasa ${formatRate(saved.effectiveRate)} ${CURRENCY_LABELS[to.currency]} por 1 ${CURRENCY_LABELS[from.currency]}`;
      Alert.alert(
        "Cambio guardado",
        saved.differencePct === null
          ? `${rate}. Sin tasa de referencia para comparar.`
          : `${rate}: ${formatPercent(saved.differencePct)} contra la referencia (${formatRate(saved.referenceRate ?? 0)}).`,
      );
    });
  }

  return (
    <View style={{ gap: 18 }}>
      <AccountPicker title="Sale de" accounts={accounts} selected={fromId} onSelect={setFromId} />
      {from ? (
        <AmountField
          label={`Entregaste (${CURRENCY_LABELS[from.currency]})`}
          value={fromText}
          onChange={setFromText}
          testID="cambio-desde"
        />
      ) : null}
      <AccountPicker
        title="Entra a"
        accounts={accounts}
        selected={to?.id}
        onSelect={setToId}
        exclude={from?.currency}
      />
      {to ? (
        <AmountField
          label={`Recibiste (${CURRENCY_LABELS[to.currency]})`}
          value={toText}
          onChange={setToText}
          testID="cambio-hacia"
        />
      ) : null}
      {warnings.map((w) => (
        <RateWarning key={w} text={w} />
      ))}
      {day.picker}
      <FormError error={error} />
      <Button label={busy ? "Guardando…" : "Guardar cambio"} onPress={save} disabled={busy} />
      <Text style={[styles.faint, { textAlign: "center" }]}>
        La tasa del cambio sale de los dos montos y se compara con la de referencia de ahora.
      </Text>
    </View>
  );
}

function DebtForm({ user, balances, categories }: FormProps & { categories: Category[] }) {
  const [direction, setDirection] = useState<DebtRow["direction"]>("i_owe");
  const [person, setPerson] = useState("");
  const [currency, setCurrency] = useState<Currency>(user.defaultCurrency);
  const [amountText, setAmountText] = useState("");
  const [concept, setConcept] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const day = useDay(user.timezone);
  const { error, setError, busy, run } = useSave();
  const options = categoryOptions(categories, "expense", null);

  function save() {
    if (!person.trim()) return setError(ENTRY_ERRORS.invalid_counterparty);
    const amount = parseAmount(amountText);
    if (amount === null) return setError(ENTRY_ERRORS.invalid_amount);
    const when = day.resolve();
    if (!when.ok) return setError(when.error);
    void run(async () => {
      await createDebt({
        direction,
        counterparty: person,
        currency,
        amount,
        description: concept.trim() || undefined,
        categoryId: categoryId ?? undefined,
        incurredAt: when.occurredAt,
      });
    });
  }

  return (
    <View style={{ gap: 18 }}>
      <Group title="¿Quién debe?">
        <Chip
          label="Yo debo"
          selected={direction === "i_owe"}
          onPress={() => setDirection("i_owe")}
        />
        <Chip
          label="Me deben"
          selected={direction === "owed_to_me"}
          onPress={() => setDirection("owed_to_me")}
        />
      </Group>
      <TextField
        label={direction === "i_owe" ? "¿A quién le debes?" : "¿Quién te debe?"}
        value={person}
        onChange={setPerson}
        placeholder="Miguel"
        testID="deuda-persona"
      />
      <Group title="Moneda">
        {CURRENCIES.map((c) => (
          <Chip
            key={c}
            label={CURRENCY_LABELS[c]}
            selected={currency === c}
            onPress={() => setCurrency(c)}
          />
        ))}
      </Group>
      <AmountField
        label={`Monto en ${CURRENCY_LABELS[currency]}`}
        value={amountText}
        onChange={setAmountText}
        testID="deuda-monto"
      />
      <RateWarning text={staleRateWarning(balances, currency)} />
      <TextField
        label="Concepto (opcional)"
        value={concept}
        onChange={setConcept}
        placeholder="préstamo, almuerzo…"
      />
      <Group title="Categoría (opcional)">
        <Chip label="Ninguna" selected={categoryId === null} onPress={() => setCategoryId(null)} />
        {options.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            selected={categoryId === c.id}
            onPress={() => setCategoryId(c.id)}
          />
        ))}
      </Group>
      {day.picker}
      <FormError error={error} />
      <Button label={busy ? "Guardando…" : "Guardar deuda"} onPress={save} disabled={busy} />
      <Text style={[styles.faint, { textAlign: "center" }]}>
        La deuda no mueve tus saldos. Cuando se pague, usa «Pagar» en la deuda.
      </Text>
    </View>
  );
}
