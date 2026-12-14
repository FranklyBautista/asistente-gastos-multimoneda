import { fireEvent, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, type AlertButton } from "react-native";

import PayDebtScreen from "@/app/pagar/[id]";
import { ENTRY_ERRORS } from "@/lib/entry";
import {
  type DebtRow,
  deleteEntry,
  getAccounts,
  getBalances,
  getDebtPayments,
  getDebts,
  getLinkedUser,
  payDebt,
} from "@/lib/queries";
import { fakeLinkedUser, renderScreen } from "@/test-utils";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () =>
  jest.requireActual<typeof import("@/test-utils")>("@/test-utils").expoRouterMock(),
);
jest.mock("@/lib/queries", () => ({
  ...jest.requireActual("@/lib/queries"),
  getLinkedUser: jest.fn(),
  getDebts: jest.fn(),
  getDebtPayments: jest.fn(),
  getAccounts: jest.fn(),
  getBalances: jest.fn(),
  payDebt: jest.fn(),
  deleteEntry: jest.fn(),
}));

const miguel: DebtRow = {
  id: "d1",
  direction: "i_owe",
  counterparty: "Miguel",
  currency: "USD",
  amount: 20,
  remaining: 20,
  status: "open",
  description: null,
  incurredAt: "2026-11-20T16:00:00Z",
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: "d1" });
  jest.mocked(getLinkedUser).mockResolvedValue(fakeLinkedUser());
  jest.mocked(getDebts).mockResolvedValue([miguel]);
  jest.mocked(getAccounts).mockResolvedValue([
    { id: "ves", name: "Banco Bs", currency: "VES" },
    { id: "usd", name: "Efectivo USD", currency: "USD" },
  ]);
  jest.mocked(getBalances).mockResolvedValue([]);
  jest.mocked(getDebtPayments).mockResolvedValue([]);
});

test("borra un pago anotado por error, con su movimiento", async () => {
  jest.mocked(getDebts).mockResolvedValue([{ ...miguel, status: "partial", remaining: 10 }]);
  jest.mocked(getDebtPayments).mockResolvedValue([
    {
      id: "p1",
      amount: 10,
      currency: "USD",
      paidAmount: 11000,
      paidCurrency: "VES",
      paidAt: "2026-12-02T23:03:00Z",
      withMovement: true,
    },
  ]);
  jest.mocked(deleteEntry).mockResolvedValue();
  await renderScreen(<PayDebtScreen />);

  // Lo que bajó la deuda y lo que se entregó en Bs; con pagos no se ofrece anular.
  expect(await screen.findByText(/11\.000,00 Bs/)).toBeTruthy();
  expect(screen.queryByText("Anular deuda")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Borrar pago de 10,00 USD"));

  const [title, message, buttons] = jest.mocked(Alert.alert).mock.calls[0];
  expect(title).toBe("¿Borrar este pago?");
  expect(message).toMatch(/se borra también su movimiento/);
  await (buttons as AlertButton[]).find((b) => b.text === "Borrar")!.onPress!();
  expect(deleteEntry).toHaveBeenCalledWith("debt_payment", "p1");
});

test("paga todo lo pendiente desde la cuenta de la moneda de la deuda", async () => {
  jest.mocked(payDebt).mockResolvedValue({ rateStale: false, remaining: 0, settled: true });
  await renderScreen(<PayDebtScreen />);

  expect(await screen.findByText("Le debes 20,00 USD a Miguel")).toBeTruthy();
  expect(screen.getByLabelText("Pagas (USD)").props.value).toBe("20");
  await fireEvent.press(screen.getByText("Guardar pago"));

  expect(payDebt).toHaveBeenCalledWith({
    debtId: "d1",
    amount: 20,
    accountId: "usd",
    paidAmount: undefined,
  });
  expect(router.back).toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledWith("Pago guardado", "La deuda quedó saldada.");
});

test("con una cuenta de otra moneda pide lo entregado en esa moneda", async () => {
  jest.mocked(payDebt).mockResolvedValue({ rateStale: false, remaining: 10, settled: false });
  await renderScreen(<PayDebtScreen />);

  await fireEvent.changeText(await screen.findByLabelText("Pagas (USD)"), "10");
  await fireEvent.press(screen.getByText("Banco Bs"));
  await fireEvent.press(screen.getByText("Guardar pago"));
  expect(screen.getByText(ENTRY_ERRORS.invalid_paid_amount)).toBeTruthy();
  expect(payDebt).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("Entregaste en Bs"), "5000");
  await fireEvent.press(screen.getByText("Guardar pago"));
  expect(payDebt).toHaveBeenCalledWith({
    debtId: "d1",
    amount: 10,
    accountId: "ves",
    paidAmount: 5000,
  });
});

test("sin movimiento solo baja la deuda", async () => {
  jest.mocked(payDebt).mockResolvedValue({ rateStale: false, remaining: 15, settled: false });
  await renderScreen(<PayDebtScreen />);

  await fireEvent.changeText(await screen.findByLabelText("Pagas (USD)"), "5");
  await fireEvent.press(screen.getByText("Sin movimiento"));
  await fireEvent.press(screen.getByText("Guardar pago"));

  expect(payDebt).toHaveBeenCalledWith({
    debtId: "d1",
    amount: 5,
    accountId: undefined,
    paidAmount: undefined,
  });
});

test("no deja pagar más de lo pendiente", async () => {
  await renderScreen(<PayDebtScreen />);
  await fireEvent.changeText(await screen.findByLabelText("Pagas (USD)"), "25");
  await fireEvent.press(screen.getByText("Guardar pago"));

  expect(screen.getByText(ENTRY_ERRORS.payment_exceeds_remaining)).toBeTruthy();
  expect(payDebt).not.toHaveBeenCalled();
});

test("anula la deuda sin pagos después de confirmar", async () => {
  jest.mocked(deleteEntry).mockResolvedValue();
  await renderScreen(<PayDebtScreen />);
  await fireEvent.press(await screen.findByText("Anular deuda"));

  const buttons = jest.mocked(Alert.alert).mock.calls[0][2] as AlertButton[];
  await buttons.find((b) => b.text === "Anular")!.onPress!();
  expect(deleteEntry).toHaveBeenCalledWith("debt", "d1");
  expect(router.back).toHaveBeenCalled();
});

test("con pagos no ofrece anular, y saldada no ofrece pagar", async () => {
  jest.mocked(getDebts).mockResolvedValue([{ ...miguel, status: "settled", remaining: 0 }]);
  await renderScreen(<PayDebtScreen />);

  expect(await screen.findByText("Esta deuda ya está saldada.")).toBeTruthy();
  expect(screen.queryByText("Guardar pago")).toBeNull();
  expect(screen.queryByText("Anular deuda")).toBeNull();
});

test("los atajos llenan la mitad o todo lo que queda", async () => {
  jest
    .mocked(getDebts)
    .mockResolvedValue([{ ...miguel, status: "partial", amount: 125, remaining: 105 }]);
  await renderScreen(<PayDebtScreen />);

  expect(await screen.findByText("Quedan 105,00 USD")).toBeTruthy();
  expect(screen.getByText("Monto original: 125,00 USD")).toBeTruthy();
  await fireEvent.press(screen.getByText("Mitad: 52,50"));
  expect(screen.getByLabelText("Pagas (USD)").props.value).toBe("52,5");
  await fireEvent.press(screen.getByText("Liquidar: 105,00"));
  expect(screen.getByLabelText("Pagas (USD)").props.value).toBe("105");
});
