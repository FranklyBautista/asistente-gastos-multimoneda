import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";

import { Text } from "@/components/text";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";
import type { DebtRow } from "@/lib/queries";
import { colors, radius } from "@/theme";

/**
 * Piezas comunes de Deudas (lista y detalle): el tono de cada deuda, la inicial de la persona y
 * la píldora de estado. Lo que debes va en rojo suave, lo que te deben en verde y lo liquidado
 * en gris; el resto de la pantalla sigue en los grises de la app.
 */
export type Tone = { fg: string; bg: string; ring: string };

const TONES = {
  i_owe: { fg: "#ff7a8a", bg: "rgba(246, 70, 93, 0.14)", ring: "rgba(246, 70, 93, 0.45)" },
  owed_to_me: {
    fg: colors.positive,
    bg: "rgba(14, 203, 129, 0.14)",
    ring: "rgba(14, 203, 129, 0.45)",
  },
  settled: { fg: colors.faint, bg: "rgba(255, 255, 255, 0.08)", ring: colors.line },
} as const satisfies Record<string, Tone>;

export function directionTone(direction: DebtRow["direction"]): Tone {
  return TONES[direction];
}

export function debtTone(debt: Pick<DebtRow, "direction" | "status">): Tone {
  return debt.status === "settled" ? TONES.settled : TONES[debt.direction];
}

export function money(amount: number, currency: DebtRow["currency"]) {
  return `${formatAmount(amount, currency)} ${CURRENCY_LABELS[currency]}`;
}

/** «Le debes 20,00 USD a Miguel» / «Miguel te debe 20,00 USD». */
export function debtTitle(d: DebtRow) {
  const m = money(d.amount, d.currency);
  return d.direction === "i_owe"
    ? `Le debes ${m} a ${d.counterparty}`
    : `${d.counterparty} te debe ${m}`;
}

/** El estado corto de la píldora: lo que queda si ya hubo pagos. */
export function statusLabel(d: DebtRow) {
  if (d.status === "settled") return d.direction === "i_owe" ? "Liquidada" : "Cobrada";
  if (d.status === "partial") return `Quedan ${money(d.remaining, d.currency)}`;
  return d.direction === "i_owe" ? "Pendiente" : "Por cobrar";
}

/** Círculo con la inicial de la persona y el borde del tono de la deuda. Decorativo. */
export function Avatar({ name, tone, size = 44 }: { name: string; tone: Tone; size?: number }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radius.pill,
        borderWidth: 2,
        borderColor: tone.ring,
        backgroundColor: colors.chip,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={{ color: colors.foreground, fontSize: size * 0.4, fontWeight: "800" }}
      >
        {name.trim().charAt(0).toUpperCase() || "?"}
      </Text>
    </View>
  );
}

export function Pill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: tone.bg,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <Text style={{ color: tone.fg, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

/** Dato suelto en una cápsula gris (fecha, moneda, descripción). */
export function MetaChip({
  icon,
  children,
}: {
  icon?: ComponentProps<typeof Ionicons>["name"];
  children: ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: "rgba(255, 255, 255, 0.06)",
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 6,
      }}
    >
      {icon ? <Ionicons name={icon} size={14} color={colors.muted} /> : null}
      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "600" }}>{children}</Text>
    </View>
  );
}

/** Consejo al pie de la pantalla, con lo que se le puede escribir al bot. */
export function Tip({ children }: { children: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 10,
        alignItems: "flex-start",
        backgroundColor: colors.surface,
        borderColor: colors.line,
        borderWidth: 1,
        borderRadius: radius.row,
        padding: 14,
      }}
    >
      <Ionicons name="bulb-outline" size={18} color={colors.warn} style={{ marginTop: 1 }} />
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, flex: 1 }}>{children}</Text>
    </View>
  );
}
