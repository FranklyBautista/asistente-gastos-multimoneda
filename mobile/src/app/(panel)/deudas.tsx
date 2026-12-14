import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { DebtProgressBar } from "@/components/debt-progress";
import {
  Avatar,
  debtTitle,
  debtTone,
  directionTone,
  Pill,
  statusLabel,
  Tip,
  type Tone,
} from "@/components/debt-ui";
import { Text } from "@/components/text";
import { Chip, Empty, ErrorState, LinkBanner, Loading, Screen, styles } from "@/components/ui";
import {
  CURRENCIES,
  CURRENCY_LABELS,
  type Currency,
  formatAmount,
  formatMovementDate,
} from "@/lib/format";
import { useLinkedUser } from "@/lib/hooks";
import { type DebtRow, type DebtTotal, getDebtTotals, getDebts } from "@/lib/queries";
import { colors, radius } from "@/theme";

type Direction = DebtRow["direction"];

/**
 * Resumen de lo que debes y te deben (por moneda, sin convertir), filtros por tipo, moneda y
 * persona, y las deudas: pendientes arriba y liquidadas tachadas al final, desde debt_balances.
 * Un toque abre la deuda para pagarla o anularla (pagar/[id], Fase 14).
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
  const [direction, setDirection] = useState<Direction>();
  const [currency, setCurrency] = useState<Currency>();
  const [person, setPerson] = useState<string>();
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
    const all = debts.data;
    const open = all.filter((d) => d.status !== "settled");
    const oweCount = open.filter((d) => d.direction === "i_owe").length;
    const owedCount = open.length - oweCount;
    const currencies = CURRENCIES.filter((c) => all.some((d) => d.currency === c));
    const people = [...new Map(all.map((d) => [personKey(d), d.counterparty])).entries()].sort(
      (a, b) => a[0].localeCompare(b[0]),
    );
    const shown = all.filter(
      (d) =>
        (!direction || d.direction === direction) &&
        (!currency || d.currency === currency) &&
        (!person || personKey(d) === person),
    );
    const pending = shown.filter((d) => d.status !== "settled");
    const settled = shown.filter((d) => d.status === "settled");
    const toggle = (d: Direction) => setDirection((current) => (current === d ? undefined : d));

    body = (
      <>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Pill label={`${oweCount} por pagar`} tone={directionTone("i_owe")} />
          <Pill label={`${owedCount} por cobrar`} tone={directionTone("owed_to_me")} />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Totals
            title="Debes"
            caption="Por pagar"
            icon="wallet-outline"
            tone={directionTone("i_owe")}
            rows={totals.data!.filter((t) => t.direction === "i_owe")}
            count={oweCount}
            selected={direction === "i_owe"}
            onPress={() => toggle("i_owe")}
          />
          <Totals
            title="Te deben"
            caption="Por cobrar"
            icon="cash-outline"
            tone={directionTone("owed_to_me")}
            rows={totals.data!.filter((t) => t.direction === "owed_to_me")}
            count={owedCount}
            selected={direction === "owed_to_me"}
            onPress={() => toggle("owed_to_me")}
          />
        </View>

        <Segmented
          value={direction}
          onChange={setDirection}
          options={[
            { value: undefined, label: `Todas (${open.length})` },
            { value: "i_owe", label: `Debo (${oweCount})` },
            { value: "owed_to_me", label: `Me deben (${owedCount})` },
          ]}
        />

        {currencies.length > 1 ? (
          <Row label="Moneda">
            <Chip label="Todas" selected={!currency} onPress={() => setCurrency(undefined)} />
            {currencies.map((c) => (
              <Chip
                key={c}
                label={CURRENCY_LABELS[c]}
                selected={currency === c}
                onPress={() => setCurrency(currency === c ? undefined : c)}
              />
            ))}
          </Row>
        ) : null}

        {people.length > 1 ? (
          <Row label="Persona">
            <Chip
              label="Todas las personas"
              selected={!person}
              onPress={() => setPerson(undefined)}
            />
            {people.map(([key, name]) => (
              <PersonChip
                key={key}
                name={name}
                selected={person === key}
                onPress={() => setPerson(person === key ? undefined : key)}
              />
            ))}
          </Row>
        ) : null}

        <Text style={styles.subtitle} accessibilityRole="header">
          Pendientes ({pending.length})
        </Text>
        {pending.length === 0 ? (
          <Text style={styles.muted}>No hay deudas pendientes con esos filtros.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {pending.map((d) => (
              <DebtItem key={d.id} d={d} timeZone={user.data!.timezone} />
            ))}
          </View>
        )}

        {settled.length > 0 ? (
          <>
            <Text style={styles.subtitle} accessibilityRole="header">
              Liquidadas ({settled.length})
            </Text>
            <View style={{ gap: 10 }}>
              {settled.map((d) => (
                <DebtItem key={d.id} d={d} timeZone={user.data!.timezone} />
              ))}
            </View>
          </>
        ) : null}

        <Tip>
          Toca una deuda para abonar, ver su historial o anularla. También puedes escribirle al bot:
          «le debo 20 dólares a Miguel».
        </Tip>
      </>
    );
  }

  return (
    <Screen
      title="Deudas"
      subtitle="Lo que debes y lo que te deben"
      refreshing={debts.isRefetching || totals.isRefetching}
      onRefresh={refresh}
    >
      {body}
    </Screen>
  );
}

/** La misma persona aunque se haya escrito con otra mayúscula o espacios. */
function personKey(d: DebtRow) {
  return d.counterparty.trim().toLowerCase();
}

/** Lo pendiente por moneda: cada deuda sigue en su moneda original, sin convertir. */
function Totals({
  title,
  caption,
  icon,
  tone,
  rows,
  count,
  selected,
  onPress,
}: {
  title: string;
  caption: string;
  icon: "wallet-outline" | "cash-outline";
  tone: Tone;
  rows: DebtTotal[];
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  const byCurrency = new Map<Currency, number>();
  for (const t of rows) byCurrency.set(t.currency, (byCurrency.get(t.currency) ?? 0) + t.remaining);
  const amounts = CURRENCIES.filter((c) => byCurrency.has(c)).map(
    (c) => [c, byCurrency.get(c) ?? 0] as const,
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={selected ? "Quita el filtro" : `Muestra solo ${caption.toLowerCase()}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          flex: 1,
          gap: 10,
          padding: 14,
          borderColor: selected ? tone.fg : tone.ring,
          backgroundColor: selected ? tone.bg : colors.surface,
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            backgroundColor: tone.bg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name={icon} size={18} color={tone.fg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.body, { fontWeight: "700" }]}>{title}</Text>
          <Text style={styles.faint}>{caption}</Text>
        </View>
      </View>
      {amounts.length === 0 ? (
        <Text style={styles.faint}>Nada pendiente.</Text>
      ) : (
        <View style={{ gap: 2 }}>
          {amounts.map(([c, amount]) => (
            <Text key={c} style={[styles.body, { fontSize: 18, fontWeight: "800" }]}>
              {formatAmount(amount, c)} <Text style={styles.muted}>{CURRENCY_LABELS[c]}</Text>
            </Text>
          ))}
        </View>
      )}
      <Text style={styles.faint}>{count === 1 ? "1 pendiente" : `${count} pendientes`}</Text>
    </Pressable>
  );
}

function Segmented({
  value,
  onChange,
  options,
}: {
  value: Direction | undefined;
  onChange: (value: Direction | undefined) => void;
  options: { value: Direction | undefined; label: string }[];
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        backgroundColor: colors.field,
        borderColor: colors.line,
        borderWidth: 1,
        borderRadius: radius.pill,
        padding: 4,
      }}
    >
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <Pressable
            key={o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: radius.pill,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 6,
              backgroundColor: selected ? colors.accent : "transparent",
            }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                color: selected ? colors.onAccent : colors.muted,
                fontSize: 13,
                fontWeight: selected ? "700" : "600",
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Fila de filtros que se desliza de lado, pegada a los bordes de la pantalla. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      accessibilityLabel={label}
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -20, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
    >
      {children}
    </ScrollView>
  );
}

function PersonChip({
  name,
  selected,
  onPress,
}: {
  name: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6 },
        selected && { backgroundColor: colors.accent, borderColor: colors.accent },
      ]}
    >
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: radius.pill,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? colors.onAccent : colors.background,
        }}
      >
        <Text
          maxFontSizeMultiplier={1.2}
          style={{ color: colors.foreground, fontSize: 12, fontWeight: "800" }}
        >
          {name.trim().charAt(0).toUpperCase()}
        </Text>
      </View>
      <Text style={[styles.chipText, selected && { color: colors.onAccent }]}>{name}</Text>
    </Pressable>
  );
}

function DebtItem({ d, timeZone }: { d: DebtRow; timeZone: string }) {
  const done = d.status === "settled";
  const who = debtTitle(d);
  const tone = debtTone(d);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? `${who}, liquidada` : `${who}, ${statusLabel(d)}`}
      accessibilityHint={done ? "Abre la deuda" : "Abre la deuda para pagarla o anularla"}
      onPress={() => router.push({ pathname: "/pagar/[id]", params: { id: d.id } })}
      style={({ pressed }) => [
        styles.row,
        { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
        pressed && { opacity: 0.7 },
        done && { opacity: 0.75 },
      ]}
    >
      <Avatar name={d.counterparty} tone={tone} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ gap: 6 }}>
          <Text
            style={[
              styles.body,
              { fontWeight: "700" },
              done && { color: colors.muted, textDecorationLine: "line-through" },
            ]}
          >
            {who}
          </Text>
          <Pill label={statusLabel(d)} tone={tone} />
        </View>
        <DebtProgressBar debt={d} />
        <Text style={styles.faint} numberOfLines={1}>
          {d.description ? `${d.description} · ` : ""}
          {formatMovementDate(d.incurredAt, timeZone)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}
