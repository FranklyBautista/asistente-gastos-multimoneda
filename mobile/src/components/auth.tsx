import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, type ReactNode, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputProps,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CurrencyIcon } from "@/components/currency";
import { Text, TextInput } from "@/components/text";
import type { Currency } from "@/lib/format";
import { colors, radius, useLargeText } from "@/theme";

/**
 * Login y registro con el estilo oscuro de la referencia de diseño (2026-12-02): título grande
 * con un emblema a la derecha, campos con ícono y el botón principal a lo ancho. El emblema es
 * el de la app (las flechas del cambio con el $) en una órbita con tres monedas, como el Inicio.
 */
export function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  // Con la letra grande del teléfono, el emblema baja debajo del título en vez de apretarlo.
  const stacked = useLargeText();
  return (
    <SafeAreaView style={auth.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={auth.content} keyboardShouldPersistTaps="handled">
          <View style={[auth.hero, stacked && { flexDirection: "column-reverse" }]}>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={auth.eyebrow}>{eyebrow}</Text>
              <Text style={auth.title} accessibilityRole="header">
                {title}
              </Text>
              <Text style={auth.subtitle}>{subtitle}</Text>
            </View>
            <Emblem />
          </View>
          <View style={{ gap: 14 }}>{children}</View>
          <View style={{ flex: 1 }} />
          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const ORBIT: { currency: Currency; angle: number }[] = [
  { currency: "USD", angle: -60 },
  { currency: "VES", angle: 75 },
  { currency: "USDT", angle: 190 },
];

/** El ícono de la app en un círculo, con una órbita punteada y tres monedas. Decorativo. */
function Emblem() {
  const size = 124;
  const ring = size / 2 - 10;
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[auth.glow, { width: size, height: size, borderRadius: size / 2 }]} />
      <View
        style={[
          auth.ring,
          { left: 10, top: 10, width: ring * 2, height: ring * 2, borderRadius: ring },
        ]}
      />
      <View style={auth.core}>
        <Image
          source={require("../../assets/images/splash-icon.png")}
          style={{ width: 34, height: 34, tintColor: colors.accent }}
        />
      </View>
      {ORBIT.map(({ currency, angle }) => {
        const rad = (angle * Math.PI) / 180;
        const coin = 26;
        return (
          <View
            key={currency}
            style={{
              position: "absolute",
              left: size / 2 + ring * Math.cos(rad) - coin / 2,
              top: size / 2 + ring * Math.sin(rad) - coin / 2,
            }}
          >
            <CurrencyIcon currency={currency} size={coin} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Un campo con ícono a la izquierda y, si es contraseña, el botón para ver lo escrito. El
 * nombre va en el placeholder (como la referencia) y en accessibilityLabel para lectores.
 */
export function AuthField({
  icon,
  label,
  secure = false,
  ...props
}: TextInputProps & {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  secure?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[auth.field, focused && { borderColor: colors.muted }]}>
      <Ionicons name={icon} size={20} color={focused ? colors.foreground : colors.faint} />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.faint}
        secureTextEntry={secure && !visible}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={auth.input}
        {...props}
      />
      {secure ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? "Ocultar la contraseña" : "Ver la contraseña"}
          hitSlop={10}
          onPress={() => setVisible((v) => !v)}
        >
          <Ionicons
            name={visible ? "eye-off-outline" : "eye-outline"}
            size={20}
            color={colors.faint}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const auth = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: 24, paddingTop: 32, gap: 28 },
  hero: { flexDirection: "row", alignItems: "center", gap: 12 },
  eyebrow: { color: colors.faint, fontSize: 13, fontWeight: "600", letterSpacing: 0.3 },
  title: {
    color: colors.foreground,
    fontSize: 34,
    fontWeight: "800",
    letterSpacing: -1,
    lineHeight: 40,
  },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  glow: { position: "absolute", backgroundColor: "rgba(255, 255, 255, 0.03)" },
  ring: {
    position: "absolute",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255, 255, 255, 0.18)",
  },
  core: {
    position: "absolute",
    left: 62 - 30,
    top: 62 - 30,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.chip,
    borderWidth: 1,
    borderColor: colors.line,
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 18,
    borderRadius: radius.row,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, color: colors.foreground, fontSize: 15, paddingVertical: 14 },
});
