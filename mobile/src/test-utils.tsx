/**
 * Ayudas para las pruebas de pantallas. No lo importa la app: solo los archivos de
 * `__tests__`, que simulan `@/lib/queries` para no tocar Supabase.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import { createElement, type ReactElement, type ReactNode } from "react";

import { Text } from "@/components/text";
import type { LinkedUser } from "@/lib/queries";

/** Un QueryClient por prueba, sin reintentos, para que los errores se vean de inmediato. */
export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
}

/** Se le puede pasar un `client` con datos ya cargados (por ejemplo, lo restaurado del llavero). */
export async function renderScreen(ui: ReactElement, client = testQueryClient()) {
  const result = await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { ...result, client };
}

/** Un usuario vinculado de prueba; se cambia solo lo que importe en cada caso. */
export function fakeLinkedUser(overrides: Partial<LinkedUser> = {}): LinkedUser {
  return {
    displayName: null,
    timezone: "America/Caracas",
    vesRateSource: "bcv",
    defaultCurrency: "USD",
    contextReplies: true,
    createdAt: "2026-10-05T15:00:00Z",
    isDemo: false,
    ...overrides,
  };
}

/** Llavero falso en memoria que valida las claves y el tamaño como expo-secure-store. */
export function fakeKeychain() {
  const items = new Map<string, string>();
  const check = (key: string) => {
    if (!/^[\w.-]+$/.test(key)) throw new Error(`Clave inválida: ${key}`);
  };
  return {
    items,
    async getItemAsync(key: string) {
      check(key);
      return items.get(key) ?? null;
    },
    async setItemAsync(key: string, value: string) {
      check(key);
      if (value.length > 2048) throw new Error("Valor demasiado grande para el llavero");
      items.set(key, value);
    },
    async deleteItemAsync(key: string) {
      check(key);
      items.delete(key);
    },
  };
}

/** Sustituto de expo-router: `router` y los parámetros se pueden revisar y fijar en cada prueba. */
export function expoRouterMock() {
  return {
    router: { back: jest.fn(), replace: jest.fn(), push: jest.fn() },
    useLocalSearchParams: jest.fn(() => ({})),
    Link: ({ children, asChild }: { children: ReactNode; asChild?: boolean }) =>
      asChild ? children : createElement(Text, null, children),
    /** Se ve como el texto «Redirige a <href>», para comprobar a dónde mandaría la pantalla. */
    Redirect: ({ href }: { href: string }) => createElement(Text, null, `Redirige a ${href}`),
  };
}
