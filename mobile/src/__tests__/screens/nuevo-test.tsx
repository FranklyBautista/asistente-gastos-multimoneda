import { fireEvent, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";

import NewEntryScreen from "@/app/nuevo/[tipo]";
import { ENTRY_ERRORS } from "@/lib/entry";
import {
  createDebt,
  createExchange,
  createTransaction,
  getAccounts,
  getBalances,
  getCategories,
  getLinkedUser,
} from "@/lib/queries";
import { fakeLinkedUser, renderScreen } from "@/test-utils";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-router", () =>
  jest.requireActual<typeof import("@/test-utils")>("@/test-utils").expoRouterMock(),
);
jest.mock("@/lib/queries", () => ({
  ...jest.requireActual("@/lib/queries"),
  getLinkedUser: jest.fn(),
  getAccounts: jest.fn(),
  getCategories: jest.fn(),
  getBalances: jest.fn(),
  createTransaction: jest.fn(),
  createExchange: jest.fn(),
  createDebt: jest.fn(),
}));

function open(tipo: string) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ tipo });
  return renderScreen(<NewEntryScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(getLinkedUser).mockResolvedValue(fakeLinkedUser({ defaultCurrency: "USD" }));
  jest.mocked(getAccounts).mockResolvedValue([
    { id: "ves", name: "Banco Bs", currency: "VES" },
    { id: "usd", name: "Efectivo USD", currency: "USD" },
    { id: "usdt", name: "Binance", currency: "USDT" },
  ]);
  jest.mocked(getCategories).mockResolvedValue([
    { id: "comida", name: "comida", kind: "expense" },
    { id: "transporte", name: "transporte", kind: "expense" },
    { id: "pago", name: "pago de deudas", kind: "expense" },
    { id: "sueldo", name: "sueldo", kind: "income" },
  ]);
  jest.mocked(getBalances).mockResolvedValue([]);
});

describe("gasto", () => {
  test("guarda con la cuenta de la moneda por defecto, el concepto y la categoría", async () => {
    jest.mocked(createTransaction).mockResolvedValue({ rateStale: false });
    await open("gasto");

    // Las categorías de deudas van con su pago, desde la deuda.
    expect(await screen.findByText("transporte")).toBeTruthy();
    expect(screen.queryByText("pago de deudas")).toBeNull();
    expect(screen.queryByText("sueldo")).toBeNull();

    await fireEvent.changeText(screen.getByLabelText("Monto en USD"), "12,50");
    await fireEvent.changeText(screen.getByLabelText("Concepto"), "almuerzo");
    await fireEvent.press(screen.getByText("Guardar gasto"));

    expect(createTransaction).toHaveBeenCalledWith({
      kind: "expense",
      amount: 12.5,
      accountId: "usd",
      categoryId: "comida",
      description: "almuerzo",
      occurredAt: undefined,
    });
    expect(router.back).toHaveBeenCalled();
  });

  test("pide el concepto antes de llamar a la base", async () => {
    await open("gasto");
    await fireEvent.changeText(await screen.findByLabelText("Monto en USD"), "5");
    await fireEvent.press(screen.getByText("Guardar gasto"));

    expect(screen.getByText(ENTRY_ERRORS.missing_concept)).toBeTruthy();
    expect(createTransaction).not.toHaveBeenCalled();
  });

  test("muestra el error de la base traducido y no vuelve atrás", async () => {
    jest.mocked(createTransaction).mockRejectedValue(new Error("missing_concept"));
    await open("gasto");
    await fireEvent.changeText(await screen.findByLabelText("Monto en USD"), "5");
    await fireEvent.changeText(screen.getByLabelText("Concepto"), "gasto");
    await fireEvent.press(screen.getByText("Guardar gasto"));

    expect(await screen.findByText(ENTRY_ERRORS.missing_concept)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  test("avisa de una tasa vieja al elegir una cuenta en Bs", async () => {
    jest.mocked(getBalances).mockResolvedValue([
      {
        accountId: "ves",
        name: "Banco Bs",
        currency: "VES",
        balance: 0,
        balanceUsd: 0,
        rateSource: "bcv",
        rateStale: true,
        rateFetchedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        rateReplaced: null,
      },
    ]);
    await open("gasto");
    expect(await screen.findByLabelText("Monto en USD")).toBeTruthy();
    expect(screen.queryByText(/es de hace/)).toBeNull();

    await fireEvent.press(screen.getByText("Banco Bs"));
    expect(await screen.findByText(/La tasa de Bs \(BCV\) es de hace 2 días/)).toBeTruthy();
  });
});

test("ingreso: solo categorías de ingreso", async () => {
  jest.mocked(createTransaction).mockResolvedValue({ rateStale: false });
  await open("ingreso");
  expect(await screen.findByText("sueldo")).toBeTruthy();
  expect(screen.queryByText("comida")).toBeNull();

  await fireEvent.changeText(screen.getByLabelText("Monto en USD"), "300");
  await fireEvent.changeText(screen.getByLabelText("Concepto"), "quincena");
  await fireEvent.press(screen.getByText("Ayer"));
  await fireEvent.press(screen.getByText("Guardar ingreso"));

  expect(createTransaction).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "income",
      categoryId: "sueldo",
      occurredAt: expect.any(String),
    }),
  );
});

test("cambio: los dos montos y la diferencia contra la referencia", async () => {
  jest.mocked(createExchange).mockResolvedValue({
    rateStale: false,
    effectiveRate: 985,
    referenceRate: 980,
    differencePct: 0.51,
  });
  await open("cambio");

  // Al principio sale de la cuenta en USD, así que Binance está en las dos listas.
  await fireEvent.press((await screen.findAllByText("Binance"))[0]);
  await fireEvent.changeText(screen.getByLabelText("Entregaste (USDT)"), "50");
  // La cuenta de destino no ofrece la misma moneda.
  expect(screen.getAllByText("Binance")).toHaveLength(1);
  await fireEvent.press(screen.getAllByText("Banco Bs")[1]);
  await fireEvent.changeText(screen.getByLabelText("Recibiste (Bs)"), "49.250");
  await fireEvent.press(screen.getByText("Guardar cambio"));

  expect(createExchange).toHaveBeenCalledWith({
    fromAccountId: "usdt",
    toAccountId: "ves",
    fromAmount: 50,
    toAmount: 49.25,
    occurredAt: undefined,
  });
  expect(Alert.alert).toHaveBeenCalledWith("Cambio guardado", expect.stringContaining("+0,51 %"));
  expect(router.back).toHaveBeenCalled();
});

test("deuda: persona, moneda y monto; el concepto y la categoría son opcionales", async () => {
  jest.mocked(createDebt).mockResolvedValue({ rateStale: false });
  await open("deuda");

  await fireEvent.press(await screen.findByText("Me deben"));
  await fireEvent.changeText(screen.getByLabelText("¿Quién te debe?"), "Miguel");
  await fireEvent.press(screen.getByText("Bs"));
  await fireEvent.changeText(screen.getByLabelText("Monto en Bs"), "2000");
  await fireEvent.press(screen.getByText("Guardar deuda"));

  expect(createDebt).toHaveBeenCalledWith({
    direction: "owed_to_me",
    counterparty: "Miguel",
    currency: "VES",
    amount: 2000,
    description: undefined,
    categoryId: undefined,
    incurredAt: undefined,
  });
});

test("un tipo desconocido no muestra formulario", async () => {
  await open("transferencia");
  expect(await screen.findByText("No se reconoce qué se quiere anotar.")).toBeTruthy();
});
