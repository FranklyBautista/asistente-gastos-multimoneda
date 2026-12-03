import { type Currency, CURRENCY_LABELS, RATE_SOURCE_LABELS } from "./format";

/**
 * Registro manual (Fase 14): lo que comparten los formularios de la app y de la web. Las reglas
 * de dinero viven en la base (create_transaction, create_exchange, create_debt, pay_debt y
 * delete_entry, migraciones 20261201120000 y 20261201130000); aquí solo se traducen sus
 * errores, se elige la fecha y se avisa de una tasa vieja antes de guardar.
 * La web usa una copia exacta de este archivo (web/src/lib/entry.ts, vigilada por parity-test.ts).
 */

export const ENTRY_TYPES = {
  gasto: "Gasto",
  ingreso: "Ingreso",
  cambio: "Cambio",
  deuda: "Deuda",
} as const;
export type EntryType = keyof typeof ENTRY_TYPES;

export function isEntryType(value: unknown): value is EntryType {
  return typeof value === "string" && Object.hasOwn(ENTRY_TYPES, value);
}

/** Los códigos que lanzan los cinco RPC, en palabras para la persona. */
export const ENTRY_ERRORS: Record<string, string> = {
  not_linked: "Vincula tu cuenta con Telegram antes de anotar.",
  invalid_kind: "Elige si es un gasto o un ingreso.",
  invalid_amount: "El monto debe ser mayor que cero y menor que 100 billones.",
  missing_concept:
    "Escribe en qué fue (por ejemplo, «almuerzo» o «pasaje»), no solo «gasto» o «pago».",
  invalid_date: "La fecha no puede ser futura.",
  account_not_found: "Esa cuenta no existe o está archivada.",
  category_mismatch: "Elige una categoría que corresponda al tipo de movimiento.",
  debt_category:
    "«Pago de deudas» y «cobro de deudas» se anotan desde la deuda, con «Pagar», para que la deuda baje.",
  rate_unavailable: "Todavía no hay tasa guardada para esa moneda; inténtalo más tarde.",
  same_currency: "Un cambio es entre dos monedas distintas.",
  invalid_direction: "Elige si tú debes o te deben.",
  invalid_counterparty: "Escribe con quién es la deuda.",
  invalid_currency: "Elige la moneda de la deuda.",
  debt_not_found: "Esa deuda ya no existe o se anuló.",
  debt_settled: "Esa deuda ya está saldada.",
  payment_exceeds_remaining: "El pago es mayor que lo que queda de la deuda.",
  invalid_paid_amount: "Escribe cuánto entregaste en la moneda de la cuenta.",
  entry_not_found: "Ya no existe o es de otra persona.",
  debt_linked:
    "Es el pago de una deuda: bórralo desde la deuda, o la deuda quedaría pagada sin que saliera la plata.",
  debt_has_payments:
    "La deuda tiene pagos: bórralos primero si la anotaste por error, y después anúlala.",
  invalid_entry: "No se reconoce qué se quiere borrar.",
};

/** Lo que se ve al abrir el movimiento de un pago de deuda: se corrige desde su deuda. */
export const DEBT_PAYMENT_HINT =
  "Es el pago de una deuda: si lo cambias aquí, la deuda quedaría descuadrada. Para corregirlo, bórralo desde la deuda y anótalo de nuevo.";

// Los más largos primero, para que ningún código gane por estar dentro de otro.
const ERROR_CODES = Object.keys(ENTRY_ERRORS).sort((a, b) => b.length - a.length);

/** El mensaje de un error de la base (el código va dentro del texto), o uno genérico. */
export function entryErrorMessage(message: string | undefined): string {
  const known = ERROR_CODES.find((code) => message?.includes(code));
  return known
    ? ENTRY_ERRORS[known]
    : "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.";
}

// ---- Avance de una deuda ----

export type DebtProgress = { paid: number; pct: number };

/**
 * Cuánto se pagó (o cobró) de una deuda y su porcentaje para la barra de avance. El 100 % es
 * solo para la saldada: con algo pendiente se queda en 99 % como mucho, y un pago chico no
 * se ve como 0 %.
 */
export function debtProgress(amount: number, remaining: number): DebtProgress {
  const paid = Math.max(0, amount - Math.max(0, remaining));
  if (remaining <= 0 || amount <= 0) return { paid, pct: 100 };
  const pct = Math.round((paid / amount) * 100);
  return { paid, pct: paid > 0 ? Math.min(99, Math.max(1, pct)) : 0 };
}

// ---- Fecha ----

/** Atajos de fecha; «otra» abre un campo DD/MM/AAAA. */
export const DAY_OPTIONS = {
  hoy: "Hoy",
  ayer: "Ayer",
  antier: "Antier",
  otra: "Otra fecha",
} as const;
export type DayOption = keyof typeof DAY_OPTIONS;

/** «20/11/2026» o «20/11» (año en curso) como `YYYY-MM-DD`; null si no es una fecha real. */
export function parseDay(text: string, today: string): string | null {
  const match = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/.exec(text.trim());
  if (!match) return null;
  const [d, m] = [Number(match[1]), Number(match[2])];
  const y = match[3] ? Number(match[3]) : Number(today.slice(0, 4));
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/** Días enteros entre dos fechas `YYYY-MM-DD`. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type DayChoice = { ok: true; occurredAt: string | undefined } | { ok: false; error: string };

/**
 * El instante que se manda como `p_occurred_at` para un día local `YYYY-MM-DD`: hoy va vacío
 * (la base pone `now()`), y un día pasado conserva la hora actual, como cuando el bot anota
 * «ayer gasté 15». La tasa es siempre la de ahora (create_transaction).
 */
export function dayToOccurredAt(day: string, timeZone: string, now = Date.now()): DayChoice {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
    return { ok: false, error: "Elige una fecha válida." };
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const back = daysBetween(day, today);
  if (back < 0) return { ok: false, error: ENTRY_ERRORS.invalid_date };
  if (back === 0) return { ok: true, occurredAt: undefined };
  return { ok: true, occurredAt: new Date(now - back * 86_400_000).toISOString() };
}

/** Lo mismo desde los atajos de la app (hoy, ayer, antier u otra fecha escrita DD/MM/AAAA). */
export function occurredAt(
  option: DayOption,
  otherText: string,
  timeZone: string,
  now = Date.now(),
): DayChoice {
  if (option === "hoy") return { ok: true, occurredAt: undefined };
  const dayAt = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(ms);
  let day: string | null;
  if (option === "ayer") day = dayAt(now - 86_400_000);
  else if (option === "antier") day = dayAt(now - 2 * 86_400_000);
  else day = parseDay(otherText, dayAt(now));
  if (!day)
    return { ok: false, error: "Escribe la fecha como DD/MM/AAAA, por ejemplo 20/11/2026." };
  return dayToOccurredAt(day, timeZone, now);
}

// ---- Tasa vieja ----

/** Las mismas 6 horas que la base (current_rate) e Inicio. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** Lo que hace falta de cada saldo (account_balances_usd) para el aviso. */
export type RateInfo = {
  currency: Currency;
  rateSource: string | null;
  rateFetchedAt: string | null;
};

/** «9 horas», «3 días»: cuánto tiene la tasa. */
function age(from: number, now: number): string {
  const hours = Math.floor((now - from) / 3_600_000);
  if (hours < 24) return hours === 1 ? "1 hora" : `${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 día" : `${days} días`;
}

/**
 * Aviso antes de guardar si la tasa con la que la base va a valorar esa moneda tiene más de
 * 6 horas: con el bot caído las tasas dejan de llegar y no se notaría. Sale de
 * account_balances_usd, que usa la misma regla que current_rate (prueba pgTAP 140). USD es el
 * pivote y no tiene fecha; sin tasa no hay aviso (la base responde rate_unavailable).
 */
export function staleRateWarning(
  balances: RateInfo[] | undefined,
  currency: Currency,
  now = Date.now(),
): string | null {
  if (currency === "USD" || !balances) return null;
  const row = balances.find((b) => b.currency === currency && b.rateFetchedAt);
  if (!row?.rateFetchedAt) return null;
  const fetched = Date.parse(row.rateFetchedAt);
  if (!(now - fetched > STALE_AFTER_MS)) return null;
  const source = RATE_SOURCE_LABELS[row.rateSource ?? ""] ?? row.rateSource ?? "";
  return `La tasa de ${CURRENCY_LABELS[currency]}${source ? ` (${source})` : ""} es de hace ${age(fetched, now)}: el equivalente en USD se calculará con ella.`;
}
