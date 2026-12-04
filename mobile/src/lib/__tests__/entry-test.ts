import {
  dayToOccurredAt,
  debtProgress,
  ENTRY_ERRORS,
  entryErrorMessage,
  isEntryType,
  occurredAt,
  parseDay,
  staleRateWarning,
} from "@/lib/entry";
import type { Balance } from "@/lib/queries";

function balance(overrides: Partial<Balance>): Balance {
  return {
    accountId: "a1",
    name: "Banesco",
    currency: "VES",
    balance: 100,
    balanceUsd: 1,
    rateSource: "bcv",
    rateStale: false,
    rateFetchedAt: null,
    rateReplaced: null,
    ...overrides,
  };
}

// 2 de diciembre de 2026 a las 15:00 en Caracas (UTC−4).
const NOW = Date.parse("2026-12-02T19:00:00Z");

describe("entryErrorMessage", () => {
  test("traduce el código que viene dentro del mensaje de la base", () => {
    expect(entryErrorMessage('new row: "missing_concept"')).toBe(ENTRY_ERRORS.missing_concept);
    expect(entryErrorMessage("payment_exceeds_remaining")).toBe(
      ENTRY_ERRORS.payment_exceeds_remaining,
    );
  });

  test("no confunde un código con otro que lo contiene", () => {
    expect(entryErrorMessage("invalid_paid_amount")).toBe(ENTRY_ERRORS.invalid_paid_amount);
    expect(entryErrorMessage("debt_not_found")).toBe(ENTRY_ERRORS.debt_not_found);
    expect(entryErrorMessage("not_linked")).toBe(ENTRY_ERRORS.not_linked);
  });

  test("sin código conocido, un mensaje genérico", () => {
    expect(entryErrorMessage("Failed to fetch")).toMatch(/No se pudo guardar/);
    expect(entryErrorMessage(undefined)).toMatch(/No se pudo guardar/);
  });
});

test("isEntryType acepta solo los cuatro tipos", () => {
  expect(["gasto", "ingreso", "cambio", "deuda"].every(isEntryType)).toBe(true);
  expect(isEntryType("toString")).toBe(false);
  expect(isEntryType(undefined)).toBe(false);
});

describe("parseDay", () => {
  test("acepta DD/MM/AAAA y DD/MM del año en curso", () => {
    expect(parseDay("20/11/2026", "2026-12-02")).toBe("2026-11-20");
    expect(parseDay("5-1", "2026-12-02")).toBe("2026-01-05");
  });

  test("rechaza fechas que no existen o mal escritas", () => {
    expect(parseDay("31/02/2026", "2026-12-02")).toBeNull();
    expect(parseDay("ayer", "2026-12-02")).toBeNull();
    expect(parseDay("", "2026-12-02")).toBeNull();
  });
});

describe("occurredAt", () => {
  const tz = "America/Caracas";

  test("hoy va vacío: la base pone la hora de ahora", () => {
    expect(occurredAt("hoy", "", tz, NOW)).toEqual({ ok: true, occurredAt: undefined });
  });

  test("ayer y antier conservan la hora actual", () => {
    expect(occurredAt("ayer", "", tz, NOW)).toEqual({
      ok: true,
      occurredAt: "2026-12-01T19:00:00.000Z",
    });
    expect(occurredAt("antier", "", tz, NOW)).toEqual({
      ok: true,
      occurredAt: "2026-11-30T19:00:00.000Z",
    });
  });

  test("ayer se cuenta en la zona del usuario, no en UTC", () => {
    // 23:30 del 2 de diciembre en Caracas ya es 3 de diciembre en UTC.
    const late = Date.parse("2026-12-03T03:30:00Z");
    const result = occurredAt("ayer", "", tz, late);
    expect(result).toEqual({ ok: true, occurredAt: "2026-12-02T03:30:00.000Z" });
  });

  test("otra fecha: pasada, de hoy, futura o mal escrita", () => {
    expect(occurredAt("otra", "20/11/2026", tz, NOW)).toEqual({
      ok: true,
      occurredAt: "2026-11-20T19:00:00.000Z",
    });
    expect(occurredAt("otra", "02/12/2026", tz, NOW)).toEqual({ ok: true, occurredAt: undefined });
    expect(occurredAt("otra", "03/12/2026", tz, NOW)).toEqual({
      ok: false,
      error: ENTRY_ERRORS.invalid_date,
    });
    expect(occurredAt("otra", "mañana", tz, NOW)).toMatchObject({ ok: false });
  });
});

describe("dayToOccurredAt (el selector de fecha de la web)", () => {
  const tz = "America/Caracas";

  test("hoy va vacío y un día pasado conserva la hora actual", () => {
    expect(dayToOccurredAt("2026-12-02", tz, NOW)).toEqual({ ok: true, occurredAt: undefined });
    expect(dayToOccurredAt("2026-11-25", tz, NOW)).toEqual({
      ok: true,
      occurredAt: "2026-11-25T19:00:00.000Z",
    });
  });

  test("rechaza el futuro y lo que no es una fecha", () => {
    expect(dayToOccurredAt("2026-12-03", tz, NOW)).toEqual({
      ok: false,
      error: ENTRY_ERRORS.invalid_date,
    });
    expect(dayToOccurredAt("", tz, NOW)).toMatchObject({ ok: false });
    expect(dayToOccurredAt("2026-13-40", tz, NOW)).toMatchObject({ ok: false });
  });
});

describe("debtProgress", () => {
  test("lo pagado y su porcentaje", () => {
    expect(debtProgress(30, 10)).toEqual({ paid: 20, pct: 67 });
    expect(debtProgress(20, 20)).toEqual({ paid: 0, pct: 0 });
  });

  test("solo la saldada llega a 100 % y un pago chico no se ve como 0 %", () => {
    expect(debtProgress(20, 0)).toEqual({ paid: 20, pct: 100 });
    expect(debtProgress(1000, 1)).toEqual({ paid: 999, pct: 99 });
    expect(debtProgress(1000, 999)).toEqual({ paid: 1, pct: 1 });
  });
});

describe("staleRateWarning", () => {
  test("avisa con la fuente y la edad si la tasa tiene más de 6 horas", () => {
    const rows = [balance({ rateFetchedAt: "2026-12-02T10:00:00Z" })];
    expect(staleRateWarning(rows, "VES", NOW)).toBe(
      "La tasa de Bs (BCV) es de hace 9 horas: el equivalente en USD se calculará con ella.",
    );
  });

  test("no avisa con una tasa reciente, en USD, sin tasa o sin saldos", () => {
    const fresh = [balance({ rateFetchedAt: "2026-12-02T15:00:00Z" })];
    expect(staleRateWarning(fresh, "VES", NOW)).toBeNull();
    expect(staleRateWarning([balance({ currency: "USD" })], "USD", NOW)).toBeNull();
    expect(staleRateWarning([balance({})], "VES", NOW)).toBeNull();
    expect(staleRateWarning(undefined, "COP", NOW)).toBeNull();
  });
});
