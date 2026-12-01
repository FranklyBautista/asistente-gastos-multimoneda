import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";

import { AuthProvider } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { testQueryClient } from "@/test-utils";

jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    },
  },
}));

type Listener = (event: AuthChangeEvent, session: Session | null) => void;

async function renderAuth() {
  const client = testQueryClient();
  await render(
    <QueryClientProvider client={client}>
      <AuthProvider>{null}</AuthProvider>
    </QueryClientProvider>,
  );
  const listener = jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0] as Listener;
  const emit = (event: AuthChangeEvent, userId: string | null) =>
    act(() => listener(event, userId ? ({ user: { id: userId } } as Session) : null));
  return { client, emit };
}

beforeEach(() => jest.clearAllMocks());

test("al cerrar sesión no quedan datos en memoria", async () => {
  const { client, emit } = await renderAuth();
  await emit("SIGNED_IN", "ana");
  client.setQueryData(["balances"], [{ name: "Banesco" }]);
  await emit("TOKEN_REFRESHED", "ana");
  expect(client.getQueryData(["balances"])).toBeDefined();

  await emit("SIGNED_OUT", null);
  expect(client.getQueryData(["balances"])).toBeUndefined();
});

test("al entrar con otra cuenta sin salir antes, no se ven los datos de la anterior", async () => {
  const { client, emit } = await renderAuth();
  await emit("INITIAL_SESSION", "ana");
  client.setQueryData(["balances"], [{ name: "Banesco" }]);

  await emit("SIGNED_IN", "beto");
  expect(client.getQueryData(["balances"])).toBeUndefined();
});
