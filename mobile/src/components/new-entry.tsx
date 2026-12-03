import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { type ComponentProps, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/text";
import { styles } from "@/components/ui";
import { ENTRY_TYPES, type EntryType } from "@/lib/entry";
import { colors, radius } from "@/theme";

const OPTIONS: { type: EntryType; icon: ComponentProps<typeof Ionicons>["name"]; hint: string }[] =
  [
    { type: "gasto", icon: "arrow-up-outline", hint: "Algo que pagaste" },
    { type: "ingreso", icon: "arrow-down-outline", hint: "Plata que te entró" },
    { type: "cambio", icon: "swap-horizontal-outline", hint: "De una moneda a otra" },
    { type: "deuda", icon: "people-outline", hint: "Le debes o te deben" },
  ];

/** Alto de la barra de pestañas de react-navigation sin el borde seguro. */
const TAB_BAR_HEIGHT = 49;

/**
 * Botón «+» sobre las pestañas (Fase 14): abre una hoja con Gasto, Ingreso, Cambio y Deuda, y
 * cada opción abre nuevo/[tipo]. Es para anotar sin el bot, por ejemplo si se cae.
 */
export function NewEntryButton() {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();

  function choose(type: EntryType) {
    setOpen(false);
    router.push({ pathname: "/nuevo/[tipo]", params: { tipo: type } });
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Anotar"
        accessibilityHint="Abre las opciones para anotar un gasto, un ingreso, un cambio o una deuda"
        testID="nuevo"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          fab.button,
          { bottom: insets.bottom + TAB_BAR_HEIGHT + 16 },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Ionicons name="add" size={30} color={colors.onAccent} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={fab.backdrop}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
        />
        <View style={[fab.panel, { paddingBottom: insets.bottom + 20 }]}>
          <View style={fab.handle} />
          <Text style={styles.subtitle} accessibilityRole="header">
            ¿Qué quieres anotar?
          </Text>
          {OPTIONS.map((o) => (
            <Pressable
              key={o.type}
              accessibilityRole="button"
              accessibilityLabel={ENTRY_TYPES[o.type]}
              accessibilityHint={o.hint}
              onPress={() => choose(o.type)}
              style={({ pressed }) => [fab.option, pressed && { opacity: 0.7 }]}
            >
              <View style={fab.icon}>
                <Ionicons name={o.icon} size={20} color={colors.foreground} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: "700" }]}>{ENTRY_TYPES[o.type]}</Text>
                <Text style={styles.faint}>{o.hint}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
}

const fab = StyleSheet.create({
  button: {
    position: "absolute",
    right: 20,
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  panel: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    padding: 20,
    gap: 10,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginBottom: 6,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
});
