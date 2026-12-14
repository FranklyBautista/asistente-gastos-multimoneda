import { fireEvent, screen } from "@testing-library/react-native";

import DebtsScreen from "@/app/(panel)/deudas";
import { type DebtRow, getDebtTotals, getDebts, getLinkedUser } from "@/lib/queries";
import { fakeLinkedUser, renderScreen } from "@/test-utils";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () =>
  jest.requireActual<typeof import("@/test-utils")>("@/test-utils").expoRouterMock(),
);
jest.mock("@/lib/queries", () => ({
  ...jest.requireActual("@/lib/queries"),
  getLinkedUser: jest.fn(),
  getDebts: jest.fn(),
  getDebtTotals: jest.fn(),
}));

const linkedUser = jest.mocked(getLinkedUser);
const debts = jest.mocked(getDebts);
const totals = jest.mocked(getDebtTotals);

const user = fakeLinkedUser({ displayName: "Frankly" });
const debt: DebtRow = {
  id: "1",
  direction: "i_owe",
  counterparty: "Miguel",
  currency: "USD",
  amount: 20,
  remaining: 20,
  status: "open",
  description: null,
  incurredAt: "2026-11-20T15:00:00Z",
};

beforeEach(() => {
  jest.clearAllMocks();
  totals.mockResolvedValue([]);
});

test("los totales vienen de la base y las liquidadas van al final, tachadas", async () => {
  linkedUser.mockResolvedValue(user);
  // La base suma todas las deudas, también las que no caben en la lista.
  totals.mockResolvedValue([
    { direction: "i_owe", currency: "USD", remaining: 20 },
    { direction: "i_owe", currency: "USD", remaining: 1010 },
    { direction: "owed_to_me", currency: "VES", remaining: 20 },
  ]);
  debts.mockResolvedValue([
    { ...debt, id: "s", counterparty: "Ana", status: "settled", remaining: 0 },
    debt,
    { ...debt, id: "p", counterparty: "Luis", status: "partial", amount: 30, remaining: 10 },
    { ...debt, id: "o", direction: "owed_to_me", counterparty: "Rosa", currency: "VES" },
  ]);
  await renderScreen(<DebtsScreen />);

  expect(await screen.findByText("Le debes 20,00 USD a Miguel")).toBeTruthy();
  // Debes: lo que suma la base por persona (no las 3 deudas de la lista).
  expect(screen.getByText(/^1\.030,00/)).toBeTruthy();
  expect(screen.getByText("Rosa te debe 20,00 Bs")).toBeTruthy();
  expect(screen.getByText("Quedan 10,00 USD")).toBeTruthy();
  // La barra de avance: lo pagado de cada deuda; lo que te deben se cuenta como cobrado.
  expect(screen.getByText("Pagado 20,00 de 30,00 USD")).toBeTruthy();
  expect(screen.getByLabelText("Pagado 20,00 de 30,00 USD, 67 %").props.accessibilityValue).toEqual(
    { min: 0, max: 100, now: 67 },
  );
  expect(screen.getByText("Cobrado 0,00 de 20,00 Bs")).toBeTruthy();
  expect(screen.getByText("Pagado 20,00 de 20,00 USD")).toBeTruthy();
  // Cuántas quedan por pagar y por cobrar, y los segmentos con sus conteos.
  expect(screen.getByText("2 por pagar")).toBeTruthy();
  expect(screen.getByText("1 por cobrar")).toBeTruthy();
  expect(screen.getByText("Debo (2)")).toBeTruthy();
  const items = screen.getAllByLabelText(/Le debes|te debe/);
  expect(items.at(-1)?.props.accessibilityLabel).toBe("Le debes 20,00 USD a Ana, liquidada");
});

test("los filtros de tipo, moneda y persona achican la lista", async () => {
  linkedUser.mockResolvedValue(user);
  debts.mockResolvedValue([
    debt,
    { ...debt, id: "l", counterparty: "Luis", currency: "COP", amount: 5000, remaining: 5000 },
    { ...debt, id: "o", direction: "owed_to_me", counterparty: "Rosa", currency: "VES" },
  ]);
  await renderScreen(<DebtsScreen />);

  expect(await screen.findByText("Pendientes (3)")).toBeTruthy();
  await fireEvent.press(screen.getByText("Me deben (1)"));
  expect(screen.getByText("Pendientes (1)")).toBeTruthy();
  expect(screen.getByText("Rosa te debe 20,00 Bs")).toBeTruthy();
  expect(screen.queryByText("Le debes 20,00 USD a Miguel")).toBeNull();

  await fireEvent.press(screen.getByText("Todas (3)"));
  await fireEvent.press(screen.getByText("COP"));
  expect(screen.getByText("Pendientes (1)")).toBeTruthy();
  expect(screen.getByText("Le debes 5.000 COP a Luis")).toBeTruthy();

  await fireEvent.press(screen.getByText("Todas"));
  await fireEvent.press(screen.getByLabelText("Miguel"));
  expect(screen.getByText("Pendientes (1)")).toBeTruthy();
  expect(screen.getByText("Le debes 20,00 USD a Miguel")).toBeTruthy();
});

test("sin vincular con Telegram muestra cómo hacerlo y no pide las deudas", async () => {
  linkedUser.mockResolvedValue(null);
  await renderScreen(<DebtsScreen />);

  expect(await screen.findByText("Vincula tu cuenta de Telegram")).toBeTruthy();
  expect(debts).not.toHaveBeenCalled();
});

test("si falla la lectura ofrece reintentar", async () => {
  linkedUser.mockResolvedValue(user);
  debts.mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce([]);
  await renderScreen(<DebtsScreen />);

  await fireEvent.press(await screen.findByText("Reintentar"));
  expect(await screen.findByText(/Sin deudas/)).toBeTruthy();
  expect(debts).toHaveBeenCalledTimes(2);
});
