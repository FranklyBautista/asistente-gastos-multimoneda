import { dehydrate, type QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { waitFor } from "@testing-library/react-native";

import { fakeKeychain, fakeLinkedUser, testQueryClient } from "@/test-utils";

import {
  busterFor,
  formatAge,
  inicioCache,
  inicioDehydrateOptions,
  MAX_AGE,
  persistInicio,
  restoreInicio,
} from "../inicio-cache";
import { CHUNK_SIZE } from "../secure-storage";

const BALANCES = [{ accountId: "a1", name: "Banesco", currency: "VES", balance: 12500 }];

/** Lo guardado de una cuenta, como lo deja persistQueryClientSave. */
function savedFor(userId: string, client: QueryClient, timestamp = Date.now()): PersistedClient {
  return {
    buster: busterFor(userId),
    timestamp,
    clientState: dehydrate(client, inicioDehydrateOptions(client)),
  };
}

function withBalances() {
  const client = testQueryClient();
  client.setQueryData(["balances"], BALANCES);
  return client;
}

test("solo se guarda Inicio que terminó bien, sin Movimientos, Deudas ni Cambios", async () => {
  const client = testQueryClient();
  client.setQueryData(["linked-user"], fakeLinkedUser());
  client.setQueryData(["balances"], BALANCES);
  client.setQueryData(["month", "2026-11-30"], { incomeUsd: 1, expensesUsd: 2 });
  client.setQueryData(["month", "2026-12-01"], { incomeUsd: 3, expensesUsd: 4 });
  client.setQueryData(["budgets", "2026-12-01"], []);
  client.setQueryData(["transactions", { currency: null }], { rows: [], total: 0, page: 1 });
  client.setQueryData(["debts"], []);
  client.setQueryData(["exchanges"], []);
  client.setQueryData(["spending-by-week", 8], []);
  await client.prefetchQuery({
    queryKey: ["pace", "2026-12-01"],
    queryFn: () => Promise.reject(new Error("Network request failed")),
  });

  const keys = dehydrate(client, inicioDehydrateOptions(client)).queries.map((q) => q.queryKey);
  // De lo diario, solo el último día; la consulta que falló no se guarda.
  expect(keys).toEqual([
    ["linked-user"],
    ["balances"],
    ["month", "2026-12-01"],
    ["budgets", "2026-12-01"],
  ]);
  expect(dehydrate(client, inicioDehydrateOptions(client)).mutations).toEqual([]);
});

test("guarda Inicio en el llavero y lo restaura al volver a abrir la app", async () => {
  const keychain = fakeKeychain();
  const cache = inicioCache(keychain, { throttleTime: 0 });
  const client = testQueryClient();
  const session = {
    queryClient: client,
    persister: cache.persister(() => true),
    userId: "ana",
    isActive: () => true,
  };
  const stop = persistInicio(session);
  client.setQueryData(["debts"], [{ id: "d1" }]);
  client.setQueryData(["balances"], BALANCES);
  await waitFor(() => expect(keychain.items.has("inicio-cache.n")).toBe(true));
  stop();
  // Todo queda bajo la clave propia, en trozos que caben en el llavero.
  expect([...keychain.items.keys()].every((k) => k.startsWith("inicio-cache."))).toBe(true);

  const reopened = testQueryClient();
  await restoreInicio({ ...session, queryClient: reopened });
  expect(reopened.getQueryData(["balances"])).toEqual(BALANCES);
  expect(reopened.getQueryData(["debts"])).toBeUndefined();
});

test("lo guardado de otra cuenta se borra sin mostrarse", async () => {
  const keychain = fakeKeychain();
  const cache = inicioCache(keychain, { throttleTime: 0 });
  const persister = cache.persister(() => true);
  await persister.persistClient(savedFor("beto", withBalances()));

  const client = testQueryClient();
  await restoreInicio({ queryClient: client, persister, userId: "ana", isActive: () => true });
  expect(client.getQueryData(["balances"])).toBeUndefined();
  expect(keychain.items.size).toBe(0);
});

test("lo guardado hace más de una semana se borra sin mostrarse", async () => {
  const keychain = fakeKeychain();
  const persister = inicioCache(keychain, { throttleTime: 0 }).persister(() => true);
  const savedAt = Date.parse("2026-11-20T12:00:00Z");
  await persister.persistClient(savedFor("ana", withBalances(), savedAt));

  const client = testQueryClient();
  const session = { queryClient: client, persister, userId: "ana", isActive: () => true };
  await restoreInicio(session, savedAt + MAX_AGE + 1);
  expect(client.getQueryData(["balances"])).toBeUndefined();
  expect(keychain.items.size).toBe(0);
});

test("una restauración que termina después de cerrar sesión no pinta nada", async () => {
  const keychain = fakeKeychain();
  const persister = inicioCache(keychain, { throttleTime: 0 }).persister(() => true);
  await persister.persistClient(savedFor("ana", withBalances()));

  const client = testQueryClient();
  await restoreInicio({ queryClient: client, persister, userId: "ana", isActive: () => false });
  expect(client.getQueryData(["balances"])).toBeUndefined();
});

test("al cerrar sesión no queda nada, ni siquiera una escritura que iba por la mitad", async () => {
  const keychain = fakeKeychain();
  // El llavero tarda: la escritura queda a medias mientras se cierra la sesión.
  let started = false;
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  const write = keychain.setItemAsync;
  keychain.setItemAsync = async (key, value) => {
    started = true;
    await slow;
    return write(key, value);
  };
  const cache = inicioCache(keychain, { throttleTime: 0 });
  let active = true;
  const persister = cache.persister(() => active);
  // Grande, para que se guarde en varios trozos.
  const client = testQueryClient();
  client.setQueryData(["balances"], [{ ...BALANCES[0], name: "x".repeat(CHUNK_SIZE * 2) }]);
  const writing = persister.persistClient(savedFor("ana", client));
  await waitFor(() => expect(started).toBe(true));

  active = false;
  const cleared = cache.clear();
  release();
  await Promise.all([writing, cleared]);
  expect(keychain.items.size).toBe(0);

  // Una escritura con retraso de la sesión ya cerrada tampoco revive los datos.
  await persister.persistClient(savedFor("ana", client));
  expect(keychain.items.size).toBe(0);
});

test("la antigüedad del aviso sin conexión se lee en palabras", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  expect(formatAge(now - 20_000, now)).toBe("unos segundos");
  expect(formatAge(now - 60_000, now)).toBe("1 minuto");
  expect(formatAge(now - 45 * 60_000, now)).toBe("45 minutos");
  expect(formatAge(now - 3 * 3_600_000 - 59 * 60_000, now)).toBe("3 horas");
  expect(formatAge(now - 24 * 3_600_000, now)).toBe("1 día");
  expect(formatAge(now - 6 * 24 * 3_600_000, now)).toBe("6 días");
});
