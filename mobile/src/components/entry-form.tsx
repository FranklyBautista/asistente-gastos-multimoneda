import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { View } from "react-native";

import { Text, TextInput } from "@/components/text";
import { Chip, styles } from "@/components/ui";
import { DAY_OPTIONS, type DayOption } from "@/lib/entry";
import type { Currency } from "@/lib/format";
import type { Account } from "@/lib/queries";
import { colors } from "@/theme";

/** Piezas de los formularios de registro manual (nuevo/[tipo] y pagar/[id]). */

/** Un título y sus opciones en fila, que bajan de línea si no caben. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>
    </View>
  );
}

/** Monto grande con teclado decimal; acepta coma o punto (parseAmount). */
export function AmountField({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  testID?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        testID={testID}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="0,00"
        placeholderTextColor={colors.faint}
        style={[styles.input, { fontSize: 22, fontWeight: "800" }]}
      />
    </View>
  );
}

/** Texto libre de una línea (concepto, persona). */
export function TextField({
  label,
  value,
  onChange,
  placeholder,
  testID,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  testID?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        maxLength={200}
        style={styles.input}
      />
    </View>
  );
}

export function AccountPicker({
  title = "Cuenta",
  accounts,
  selected,
  onSelect,
  exclude,
}: {
  title?: string;
  accounts: Account[];
  selected: string | undefined;
  onSelect: (id: string) => void;
  /** Monedas que no se ofrecen (en un cambio, la de la cuenta de origen). */
  exclude?: Currency;
}) {
  return (
    <Group title={title}>
      {accounts
        .filter((a) => a.currency !== exclude)
        .map((a) => (
          <Chip
            key={a.id}
            label={a.name}
            selected={selected === a.id}
            onPress={() => onSelect(a.id)}
          />
        ))}
    </Group>
  );
}

/** Hoy por defecto, con atajos para ayer y antier y un campo para otra fecha. */
export function DayPicker({
  option,
  onOption,
  other,
  onOther,
}: {
  option: DayOption;
  onOption: (option: DayOption) => void;
  other: string;
  onOther: (text: string) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Group title="Fecha">
        {(Object.keys(DAY_OPTIONS) as DayOption[]).map((d) => (
          <Chip
            key={d}
            label={DAY_OPTIONS[d]}
            selected={option === d}
            onPress={() => onOption(d)}
          />
        ))}
      </Group>
      {option === "otra" ? (
        <TextInput
          accessibilityLabel="Fecha (DD/MM/AAAA)"
          value={other}
          onChangeText={onOther}
          placeholder="DD/MM/AAAA"
          placeholderTextColor={colors.faint}
          keyboardType="numbers-and-punctuation"
          style={styles.input}
        />
      ) : null}
    </View>
  );
}

/** El aviso de tasa vieja (staleRateWarning), en el color de las alertas de Inicio. */
export function RateWarning({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View
      style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={text}
    >
      <Ionicons name="time-outline" size={16} color={colors.warn} style={{ marginTop: 2 }} />
      <Text style={{ color: colors.warn, fontSize: 13, fontWeight: "600", flex: 1 }}>{text}</Text>
    </View>
  );
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite">
      {error}
    </Text>
  );
}
