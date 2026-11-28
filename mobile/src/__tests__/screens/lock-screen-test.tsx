import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { HiddenWhileLocked } from "@/components/lock-screen";
import { useAppLock } from "@/lib/app-lock-provider";

jest.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock("@/lib/app-lock-provider", () => ({ useAppLock: jest.fn() }));

const mockedLock = jest.mocked(useAppLock);

async function renderBalance(locked: boolean) {
  mockedLock.mockReturnValue({ locked } as ReturnType<typeof useAppLock>);
  await render(
    <HiddenWhileLocked>
      <Text>Saldo total $1.080,50</Text>
    </HiddenWhileLocked>,
  );
}

test("con la app bloqueada, los lectores de pantalla no llegan a los saldos", async () => {
  await renderBalance(true);
  expect(screen.queryByText("Saldo total $1.080,50")).toBeNull();
  const hidden = screen.getByText("Saldo total $1.080,50", { includeHiddenElements: true });
  expect(hidden).toBeTruthy();
});

test("desbloqueada, la app se lee normal", async () => {
  await renderBalance(false);
  expect(screen.getByText("Saldo total $1.080,50")).toBeTruthy();
});
