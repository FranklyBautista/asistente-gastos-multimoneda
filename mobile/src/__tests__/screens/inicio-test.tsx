import { screen } from "@testing-library/react-native";

import HomeScreen from "@/app/(panel)/index";
import { localToday } from "@/lib/format";
import {
  type Balance,
  getBalances,
  getBudgets,
  getLinkedUser,
  getPeriodTotals,
  getSpendingPace,
} from "@/lib/queries";
import { fakeLinkedUser, renderScreen, testQueryClient } from "@/test-utils";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () =>
  jest.requireActual<typeof import("@/test-utils")>("@/test-utils").expoRouterMock(),
);
// La órbita es animación (Reanimated); aquí importan los datos de las tarjetas.
jest.mock("@/components/balance-orbit", () => ({
  BalanceOrbit: () => null,
  groupByCurrency: () => [],
}));
jest.mock("@/lib/queries", () => ({
  ...jest.requireActual("@/lib/queries"),
  getLinkedUser: jest.fn(),
  getBalances: jest.fn(),
  getPeriodTotals: jest.fn(),
  getBudgets: jest.fn(),
  getSpendingPace: jest.fn(),
}));

const user = fakeLinkedUser();
const banesco: Balance = {
  accountId: "a1",
  name: "Banesco",
  currency: "VES",
  balance: 12500,
  balanceUsd: 25,
  rateSource: "bcv",
  rateStale: false,
  rateFetchedAt: "2026-11-20T15:00:00Z",
  rateReplaced: null,
};
const month = { incomeUsd: 100, expensesUsd: 40 };
const pace = { windowDays: null, expensesUsd: 0 };

function online() {
  jest.mocked(getLinkedUser).mockResolvedValue(user);
  jest.mocked(getBalances).mockResolvedValue([banesco]);
  jest.mocked(getPeriodTotals).mockResolvedValue(month);
  jest.mocked(getBudgets).mockResolvedValue([]);
  jest.mocked(getSpendingPace).mockResolvedValue(pace);
}

function offline() {
  const failed = new Error("TypeError: Network request failed");
  for (const fn of [getLinkedUser, getBalances, getPeriodTotals, getBudgets, getSpendingPace]) {
    jest.mocked(fn).mockRejectedValue(failed);
  }
}

beforeEach(() => jest.clearAllMocks());

test("sin conexión muestra lo guardado con un aviso de cuándo es", async () => {
  offline();
  // Lo que dejó restaurado InicioCacheProvider: traído hace 3 horas y 5 minutos.
  const client = testQueryClient();
  const updatedAt = Date.now() - (3 * 60 + 5) * 60_000;
  const today = localToday(user.timezone);
  client.setQueryData(["linked-user"], user, { updatedAt });
  client.setQueryData(["balances"], [banesco], { updatedAt });
  client.setQueryData(["month", today], month, { updatedAt });
  client.setQueryData(["budgets", today], [], { updatedAt });
  client.setQueryData(["pace", today], pace, { updatedAt });
  await renderScreen(<HomeScreen />, client);

  expect(await screen.findByText("Sin conexión · datos de hace 3 horas")).toBeTruthy();
  expect(
    screen.getByLabelText("Sin conexión. Se muestran los datos guardados de hace 3 horas."),
  ).toBeTruthy();
  expect(screen.getByText("Banesco")).toBeTruthy();
  expect(screen.queryByText(/No se pudieron cargar los datos/)).toBeNull();
  // Sí intentó traer datos nuevos.
  expect(getBalances).toHaveBeenCalled();
});

test("con datos frescos no hay aviso", async () => {
  online();
  await renderScreen(<HomeScreen />);

  expect(await screen.findByText("Banesco")).toBeTruthy();
  expect(screen.queryByText(/Sin conexión/)).toBeNull();
});

test("sin nada guardado y sin red, la pantalla de error", async () => {
  offline();
  await renderScreen(<HomeScreen />);

  expect(await screen.findByText(/No se pudieron cargar los datos/)).toBeTruthy();
  expect(screen.queryByText(/Sin conexión ·/)).toBeNull();
});
