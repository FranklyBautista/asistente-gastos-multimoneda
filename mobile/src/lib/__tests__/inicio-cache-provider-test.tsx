import { dehydrate, QueryClientProvider, useIsRestoring } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Text } from "react-native";

import { useAuth } from "@/lib/auth";
import { busterFor, inicioCache, inicioDehydrateOptions } from "@/lib/inicio-cache";
import { InicioCacheProvider } from "@/lib/inicio-cache-provider";
import { fakeKeychain, testQueryClient } from "@/test-utils";

jest.mock("expo-secure-store", () =>
  jest.requireActual<typeof import("@/test-utils")>("@/test-utils").fakeKeychain(),
);
jest.mock("@/lib/auth", () => ({ useAuth: jest.fn() }));

const keychain = SecureStore as unknown as ReturnType<typeof fakeKeychain>;
const BALANCES = [{ accountId: "a1", name: "Banesco", currency: "VES", balance: 12500 }];

function signedInAs(userId: string | null) {
  jest.mocked(useAuth).mockReturnValue({
    session: userId ? { user: { id: userId } } : null,
    loading: false,
  } as unknown as ReturnType<typeof useAuth>);
}

/** Deja en el llavero el Inicio de `userId`, como si lo hubiera guardado una sesión anterior. */
async function savedInicio(userId: string) {
  const client = testQueryClient();
  client.setQueryData(["balances"], BALANCES);
  await inicioCache(keychain, { throttleTime: 0 })
    .persister(() => true)
    .persistClient({
      buster: busterFor(userId),
      timestamp: Date.now(),
      clientState: dehydrate(client, inicioDehydrateOptions(client)),
    });
}

function Probe() {
  return <Text>{useIsRestoring() ? "restaurando" : "listo"}</Text>;
}

async function renderProvider() {
  const client = testQueryClient();
  const ui = () => (
    <QueryClientProvider client={client}>
      <InicioCacheProvider>
        <Probe />
      </InicioCacheProvider>
    </QueryClientProvider>
  );
  const result = await render(ui());
  return { client, rerender: () => result.rerender(ui()) };
}

beforeEach(() => {
  jest.clearAllMocks();
  keychain.items.clear();
});

afterEach(() => jest.restoreAllMocks());

test("al abrir la app restaura Inicio de la cuenta antes de pedir nada a la red", async () => {
  await savedInicio("ana");
  signedInAs("ana");
  const { client } = await renderProvider();

  expect(await screen.findByText("listo")).toBeTruthy();
  expect(client.getQueryData(["balances"])).toEqual(BALANCES);
});

test("con otra cuenta no se ve lo guardado y se borra", async () => {
  await savedInicio("beto");
  signedInAs("ana");
  const { client } = await renderProvider();

  expect(await screen.findByText("listo")).toBeTruthy();
  expect(client.getQueryData(["balances"])).toBeUndefined();
  await waitFor(() => expect(keychain.items.size).toBe(0));
});

test("al cerrar sesión borra lo guardado", async () => {
  signedInAs("ana");
  const { client, rerender } = await renderProvider();
  expect(await screen.findByText("listo")).toBeTruthy();
  client.setQueryData(["balances"], BALANCES);
  await waitFor(() => expect(keychain.items.has("inicio-cache.n")).toBe(true));

  // La memoria la vacía AuthProvider con SIGNED_OUT (auth-test.tsx); aquí, el llavero.
  signedInAs(null);
  await rerender();
  await waitFor(() => expect(keychain.items.size).toBe(0));
});

test("una restauración que tarda no repinta datos después de cerrar sesión", async () => {
  await savedInicio("ana");
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  const read = keychain.getItemAsync;
  jest.spyOn(keychain, "getItemAsync").mockImplementation(async (key) => {
    await slow;
    return read(key);
  });
  signedInAs("ana");
  const { client, rerender } = await renderProvider();
  expect(screen.getByText("restaurando")).toBeTruthy();

  signedInAs(null);
  await rerender();
  release();
  await waitFor(() => expect(keychain.items.size).toBe(0));
  expect(client.getQueryData(["balances"])).toBeUndefined();
});
