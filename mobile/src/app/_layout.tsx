import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { HiddenWhileLocked, LockScreen } from "@/components/lock-screen";
import { AppLockProvider } from "@/lib/app-lock-provider";
import { AuthProvider } from "@/lib/auth";
import { keepInicioQueries } from "@/lib/inicio-cache";
import { InicioCacheProvider } from "@/lib/inicio-cache-provider";
import { colors } from "@/theme";

// Datos financieros personales: en memoria y nunca en disco sin cifrar. Solo Inicio se guarda
// además en el llavero, para verlo sin conexión (inicio-cache.ts).
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
});
keepInicioQueries(queryClient);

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
};

export default function RootLayout() {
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
