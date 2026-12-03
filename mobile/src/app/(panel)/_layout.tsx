import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { type ColorValue, View } from "react-native";

import { NewEntryButton } from "@/components/new-entry";
import { Text } from "@/components/text";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors, fitInShape } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

function icon(name: IconName) {
  // Los tintes de la barra son strings (colors.accent y colors.muted).
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return (
      <Ionicons name={name} color={typeof color === "string" ? color : undefined} size={size} />
    );
  }
  return TabIcon;
}

/** Cinco pestañas en el ancho del teléfono: la etiqueta crece con tope y se encoge antes que cortarse. */
function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return (
    <Text style={{ color, fontSize: 11, fontWeight: "600" }} {...fitInShape}>
      {children}
    </Text>
  );
}

/** Las cinco secciones del panel y el «+» para anotar a mano; sin sesión, al login. */
export default function PanelLayout() {
  const { session, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: { backgroundColor: "#181a20", borderTopColor: colors.line },
          tabBarLabel: TabLabel,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: "Inicio", tabBarIcon: icon("wallet-outline") }}
        />
        <Tabs.Screen
          name="movimientos"
          options={{ title: "Movimientos", tabBarIcon: icon("list-outline") }}
        />
        <Tabs.Screen
          name="graficas"
          options={{ title: "Gráficas", tabBarIcon: icon("bar-chart-outline") }}
        />
        <Tabs.Screen
          name="cambios"
          options={{ title: "Cambios", tabBarIcon: icon("swap-horizontal-outline") }}
        />
        <Tabs.Screen
          name="deudas"
          options={{ title: "Deudas", tabBarIcon: icon("people-outline") }}
        />
      </Tabs>
      <NewEntryButton />
    </View>
  );
}
