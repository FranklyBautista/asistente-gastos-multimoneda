import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";

import { HiddenWhileLocked, LockScreen } from "@/components/lock-screen";
import { AppLockProvider } from "@/lib/app-lock-provider";
import { AuthProvider } from "@/lib/auth";
import { ENTRY_TYPES, isEntryType } from "@/lib/entry";
import { keepInicioQueries } from "@/lib/inicio-cache";
import { InicioCacheProvider } from "@/lib/inicio-cache-provider";
import { colors, fontFamily, fontFiles } from "@/theme";

// Datos financieros personales: en memoria y nunca en disco sin cifrar. Solo Inicio se guarda
// además en el llavero, para verlo sin conexión (inicio-cache.ts).
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
});
keepInicioQueries(queryClient);

// El splash sigue hasta que carga la fuente, para no ver el texto cambiar de letra al abrir.
SplashScreen.preventAutoHideAsync();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.background,
    primary: colors.accent,
    text: colors.foreground,
    border: colors.line,
  },
  // Encabezados y pestañas con la fuente de la app (los pesos de react-navigation).
  fonts: {
    regular: { fontFamily, fontWeight: "400" },
    medium: { fontFamily, fontWeight: "500" },
    bold: { fontFamily, fontWeight: "700" },
    heavy: { fontFamily, fontWeight: "800" },
  },
} as const;

/** «Nuevo gasto», «Nuevo ingreso», «Nuevo cambio» o «Nueva deuda». */
function newEntryTitle(tipo: string | undefined): string {
  if (!isEntryType(tipo)) return "Anotar";
  const label = ENTRY_TYPES[tipo].toLowerCase();
  return tipo === "deuda" ? `Nueva ${label}` : `Nuevo ${label}`;
}

export default function RootLayout() {
  // Los cinco pesos bajo una sola familia: fontWeight elige el archivo (theme.ts).
  const [loaded, error] = useFonts([{ fontFamily, fontDefinitions: [...fontFiles] }]);
  const ready = loaded || error !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  // Si la fuente no carga, la app sigue con la del sistema en lugar de quedarse en el splash.
  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <InicioCacheProvider>
          <AppLockProvider>
            <ThemeProvider value={theme}>
              <StatusBar style="light" />
              <HiddenWhileLocked>
                <Stack screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="(panel)" />
                  <Stack.Screen name="(cuenta)" />
                  <Stack.Screen
                    name="vincular"
                    options={{
                      headerShown: true,
                      title: "Vincular con Telegram",
                      presentation: "modal",
                    }}
                  />
                  <Stack.Screen
                    name="editar/[id]"
                    options={{ headerShown: true, title: "Editar movimiento" }}
                  />
                  <Stack.Screen
                    name="nuevo/[tipo]"
                    options={({ route }) => ({
                      headerShown: true,
                      title: newEntryTitle((route.params as { tipo?: string } | undefined)?.tipo),
                    })}
                  />
                  <Stack.Screen
                    name="pagar/[id]"
                    options={{ headerShown: true, title: "Detalle de deuda" }}
                  />
                  <Stack.Screen name="perfil" options={{ headerShown: true, title: "Perfil" }} />
                </Stack>
              </HiddenWhileLocked>
              <LockScreen />
            </ThemeProvider>
          </AppLockProvider>
        </InicioCacheProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
