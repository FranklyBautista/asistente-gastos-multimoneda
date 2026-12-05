import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { type Currency, isCurrency, isKind, type Kind } from "@/lib/format";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

/**
 * Capa de acceso a datos: la única puerta de la web a Supabase. Cada consulta pasa por la
 * RLS de la sesión, así que solo devuelve datos de quien inició sesión (ADR 0012). Nada de
 * esto se cachea entre peticiones: son datos financieros personales.
 */

export type LinkedUser = {
  displayName: string | null;
  timezone: string;
  vesRateSource: string;
  defaultCurrency: Currency;
  /** La cuenta demo de /descargar: no se puede borrar y se restaura cada hora. */
  isDemo: boolean;
};
export type Session = { email: string; user: LinkedUser | null };

/** Sesión y usuario del bot vinculado; una sola lectura por petición. */
export const getSession = cache(async (): Promise<Session> => {
  // Siempre en la petición: el cliente de Supabase usa la hora actual para validar la sesión,
  // y Next.js no permite eso durante un prerender.
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login");
  const email = String(claims.claims.email ?? "");

  const { data: user, error } = await supabase
    .from("users")
    .select("display_name, timezone, ves_rate_source, default_currency, is_demo")
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el usuario: ${error.message}`);
  return {
    email,
    user: user
      ? {
          displayName: user.display_name,
          timezone: user.timezone,
          vesRateSource: user.ves_rate_source,
          defaultCurrency: isCurrency(user.default_currency) ? user.default_currency : "USD",
          isDemo: user.is_demo,
        }
      : null,
  };
});

/**
 * La hora de la petición, para que el aviso de tasa vieja se calcule igual en el servidor y al
 * hidratar. Va después de getSession(), que ya marcó la página como dinámica.
 */
export function requestNow(): number {
  return Date.now();
}

function currency(value: unknown): Currency {
  if (!isCurrency(value)) throw new Error(`Moneda desconocida: ${String(value)}`);
  return value;
}

function kind(value: unknown): Kind {
  if (!isKind(value)) throw new Error(`Tipo de movimiento desconocido: ${String(value)}`);
  return value;
}

// ---- Saldos ----

export type Balance = {
  accountId: string;
  name: string;
  currency: Currency;
  balance: number;
  /** null si la moneda todavía no tiene tasa guardada. */
  balanceUsd: number | null;
  rateSource: string | null;
  usdPerUnit: number | null;
  rateFetchedAt: string | null;
  rateStale: boolean;
  /** La fuente del usuario que se reemplazó porque no tenía tasa fresca (solo Bs). */
  rateReplaced: string | null;
};

export async function getBalances(): Promise<Balance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("account_balances_usd")
    .select("*")
    .order("currency")
    .order("name");
  if (error) throw new Error(`No se pudieron leer los saldos: ${error.message}`);
  return data.map((row) => {
    if (!row.account_id || !row.name) {
      throw new Error(`Saldo con datos incompletos: ${JSON.stringify(row)}`);
    }
    return {
      accountId: row.account_id,
      name: row.name,
      currency: currency(row.currency),
      balance: Number(row.balance ?? 0),
      balanceUsd: row.balance_usd === null ? null : Number(row.balance_usd),
      rateSource: row.rate_source,
      usdPerUnit: row.usd_per_unit === null ? null : Number(row.usd_per_unit),
      rateFetchedAt: row.rate_fetched_at,
      rateStale: Boolean(row.rate_stale),
      rateReplaced: row.rate_replaced,
    };
  });
}

// ---- Movimientos ----

export type TransactionFilters = {
  currency?: Currency;
  kind?: Kind;
  categoryId?: string;
  from?: string;
  to?: string;
};

export type TransactionRow = {
  id: string;
  occurredAt: string;
  kind: Kind;
  amount: number;
  currency: Currency;
  accountName: string;
  categoryName: string | null;
  description: string | null;
  amountUsd: number;
  edited: boolean;
};

export const PAGE_SIZE = 25;

export async function listTransactions(
  filters: TransactionFilters,
  page: number,
): Promise<{ rows: TransactionRow[]; total: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_transactions", {
    p_currency: filters.currency,
    p_kind: filters.kind,
    p_category_id: filters.categoryId,
    p_from: filters.from,
    p_to: filters.to,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(`No se pudieron leer los movimientos: ${error.message}`);
  return {
    total: data.length ? Number(data[0].total) : 0,
    rows: data.map((r) => ({
      id: r.id,
      occurredAt: r.occurred_at,
      kind: kind(r.kind),
      amount: Number(r.amount),
      currency: currency(r.currency),
      accountName: r.account_name,
      // Sin categoría llega null aunque los tipos generados digan string.
      categoryName: (r.category_name as string | null) ?? null,
      description: (r.description as string | null) ?? null,
      amountUsd: Number(r.amount_usd),
      edited: r.edited,
    })),
  };
}

/**
 * Ingresos y gastos en USD entre dos días locales (incluidos), sumados en la base con
 * period_totals (migración 20261127120000), sin tope de movimientos.
 */
export async function getPeriodTotals(
  from: string,
  to: string,
): Promise<{ incomeUsd: number; expensesUsd: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("period_totals", { p_from: from, p_to: to }).single();
  if (error) throw new Error(`No se pudieron leer los totales: ${error.message}`);
  return { incomeUsd: Number(data.income_usd), expensesUsd: Number(data.expenses_usd) };
}

export type EditableTransaction = {
  id: string;
  kind: Kind;
  amount: number;
  currency: Currency;
  accountId: string;
  categoryId: string | null;
  description: string | null;
  occurredAt: string;
  rawText: string | null;
  /** Es el pago de una deuda vigente: edit_transaction lo rechaza con debt_linked. */
  debtLinked: boolean;
  /** La deuda de ese pago, para cambiarlo o borrarlo desde ella (/deudas/[id]). */
  debtId: string | null;
};

export async function getTransaction(id: string): Promise<EditableTransaction | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select(
      "id, kind, amount, currency, account_id, category_id, description, occurred_at, raw_text",
    )
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el movimiento: ${error.message}`);
  if (!data) return null;
  // Un movimiento tiene como mucho un pago vigente (índice debt_payments_transaction_once).
  const { data: payment, error: debtError } = await supabase
    .from("debt_payments")
    .select("debt_id")
    .eq("transaction_id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (debtError) throw new Error(`No se pudo leer el movimiento: ${debtError.message}`);
  return {
    id: data.id,
    kind: kind(data.kind),
    amount: Number(data.amount),
    currency: currency(data.currency),
    accountId: data.account_id,
    categoryId: data.category_id,
    description: data.description,
    occurredAt: data.occurred_at,
    rawText: data.raw_text,
    debtLinked: payment !== null,
    debtId: payment?.debt_id ?? null,
  };
}

/** Saldo de la moneda del movimiento justo antes y justo después de él. */
export type BalanceAround = { currency: Currency; before: number; after: number };

/**
 * `balance_around_transaction` (migración 20261202120000): suma las cuentas de esa moneda que
 * se ven en Inicio. null si el movimiento no existe, se borró o es de otra persona.
 */
export async function getBalanceAround(id: string): Promise<BalanceAround | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("balance_around_transaction", { p_id: id })
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el saldo: ${error.message}`);
  return data
    ? {
        currency: currency(data.currency),
        before: Number(data.balance_before),
        after: Number(data.balance_after),
      }
    : null;
}

export type Account = { id: string; name: string; currency: Currency };
export type Category = { id: string; name: string; kind: Kind };

export async function getAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, currency")
    .eq("archived", false)
    .order("currency")
    .order("name");
  if (error) throw new Error(`No se pudieron leer las cuentas: ${error.message}`);
  return data.map((a) => ({ id: a.id, name: a.name, currency: currency(a.currency) }));
}

export async function getCategories(): Promise<Category[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, kind")
    .order("kind")
    .order("name");
  if (error) throw new Error(`No se pudieron leer las categorías: ${error.message}`);
  return data.map((c) => ({ id: c.id, name: c.name, kind: kind(c.kind) }));
}

// ---- Gráficas ----

export type CategorySpending = { category: string; totalUsd: number; movements: number };
export type WeekSpending = { weekStart: string; expensesUsd: number; incomeUsd: number };
export type BolivarRate = { day: string; source: string; usdPerUnit: number };

export async function getSpendingByCategory(from: string, to: string): Promise<CategorySpending[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spending_by_category", { p_from: from, p_to: to });
  if (error) throw new Error(`No se pudo leer el gasto por categoría: ${error.message}`);
  return data.map((r) => ({
    category: r.category,
    totalUsd: Number(r.total_usd),
    movements: Number(r.movements),
  }));
}

export async function getSpendingByWeek(weeks: number): Promise<WeekSpending[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spending_by_week", { p_weeks: weeks });
  if (error) throw new Error(`No se pudo leer el gasto por semana: ${error.message}`);
  return data.map((r) => ({
    weekStart: r.week_start,
    expensesUsd: Number(r.expenses_usd),
    incomeUsd: Number(r.income_usd),
  }));
}

export type DayTotals = {
  day: string;
  incomeUsd: number;
  expensesUsd: number;
  expensesCount: number;
};
export type MonthCategorySpending = { month: string; category: string; totalUsd: number };

/** Ingresos y gastos de cada día local del rango (incluidos), con ceros en los días vacíos. */
export async function getDailyTotals(from: string, to: string): Promise<DayTotals[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("daily_totals", { p_from: from, p_to: to });
  if (error) throw new Error(`No se pudo leer el gasto por día: ${error.message}`);
  return data.map((r) => ({
    day: r.day,
    incomeUsd: Number(r.income_usd),
    expensesUsd: Number(r.expenses_usd),
    expensesCount: Number(r.expenses_count),
  }));
}

/** Gasto por mes local y categoría; el primer y el último mes se cortan en el rango. */
export async function getSpendingByMonthCategory(
  from: string,
  to: string,
): Promise<MonthCategorySpending[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spending_by_month_category", {
    p_from: from,
    p_to: to,
  });
  if (error) throw new Error(`No se pudo leer el gasto por mes: ${error.message}`);
  return data.map((r) => ({ month: r.month, category: r.category, totalUsd: Number(r.total_usd) }));
}

/** Día local del primer movimiento, para recortar el rango de las gráficas; null si no hay. */
export async function getFirstDay(timeZone: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select("occurred_at")
    .is("deleted_at", null)
    .order("occurred_at")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el primer movimiento: ${error.message}`);
  if (!data) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(data.occurred_at));
}

export async function getBolivarRates(days: number): Promise<BolivarRate[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bolivar_rates", { p_days: days });
  if (error) throw new Error(`No se pudo leer la tasa del bolívar: ${error.message}`);
  return data.map((r) => ({ day: r.day, source: r.source, usdPerUnit: Number(r.usd_per_unit) }));
}

// ---- Hábitos (Fase 12) ----

export type BudgetRow = { id: string; category: string; limitUsd: number; spentUsd: number };
export type SpendingPace = { windowDays: number | null; expensesUsd: number };

/** Topes vigentes con lo gastado en el mes local en curso (vista `budget_progress`). */
export async function getBudgets(): Promise<BudgetRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("budget_progress").select("*").order("category");
  if (error) throw new Error(`No se pudieron leer los topes: ${error.message}`);
  return data.map((r) => ({
    id: String(r.budget_id),
    category: String(r.category),
    limitUsd: Number(r.limit_usd),
    spentUsd: Number(r.spent_usd ?? 0),
  }));
}

/** Ritmo de gasto para el colchón: días de historial usados (null sin movimientos) y su gasto. */
export async function getSpendingPace(): Promise<SpendingPace> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spending_pace", { p_days: 90 });
  if (error) throw new Error(`No se pudo leer el ritmo de gasto: ${error.message}`);
  // Sin movimientos la función devuelve nulls aunque los tipos generados digan number.
  const row = data[0] as { window_days: number | null; expenses_usd: number | null } | undefined;
  return {
    windowDays: row?.window_days ?? null,
    expensesUsd: Number(row?.expenses_usd ?? 0),
  };
}

// ---- Cambios entre monedas ----

export type ExchangeRow = {
  id: string;
  occurredAt: string;
  fromAmount: number;
  fromCurrency: Currency;
  fromAccount: string;
  toAmount: number;
  toCurrency: Currency;
  toAccount: string;
  effectiveRate: number;
  referenceRate: number | null;
  differencePct: number | null;
};

export async function getExchanges(): Promise<ExchangeRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("exchange_history")
    .select("*")
    .order("occurred_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`No se pudieron leer los cambios: ${error.message}`);
  return data.map((r) => ({
    id: String(r.id),
    occurredAt: String(r.occurred_at),
    fromAmount: Number(r.from_amount),
    fromCurrency: currency(r.from_currency),
    fromAccount: String(r.from_account),
    toAmount: Number(r.to_amount),
    toCurrency: currency(r.to_currency),
    toAccount: String(r.to_account),
    effectiveRate: Number(r.effective_rate),
    referenceRate: r.reference_rate === null ? null : Number(r.reference_rate),
    differencePct: r.difference_pct === null ? null : Number(r.difference_pct),
  }));
}

export type DebtDirection = "i_owe" | "owed_to_me";
export type DebtStatus = "open" | "partial" | "settled";

export type DebtRow = {
  id: string;
  direction: DebtDirection;
  counterparty: string;
  counterpartyKey: string;
  currency: Currency;
  amount: number;
  remaining: number;
  status: DebtStatus;
  description: string | null;
  categoryId: string | null;
  incurredAt: string;
  lastPaidAt: string | null;
};

type DebtBalanceRow = Database["public"]["Views"]["debt_balances"]["Row"];

function debtRow(r: DebtBalanceRow): DebtRow {
  return {
    id: String(r.debt_id),
    direction: r.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
    counterparty: String(r.counterparty),
    counterpartyKey: String(r.counterparty_key),
    currency: currency(r.currency),
    amount: Number(r.amount),
    remaining: Number(r.remaining),
    status: r.status === "settled" || r.status === "partial" ? r.status : "open",
    description: r.description,
    categoryId: r.category_id,
    incurredAt: String(r.incurred_at),
    lastPaidAt: r.last_paid_at,
  };
}

/** Deudas vigentes (sin las anuladas) desde `debt_balances`, bajo la RLS de la sesión. */
export async function getDebts(): Promise<DebtRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debt_balances")
    .select("*")
    .order("incurred_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`No se pudieron leer las deudas: ${error.message}`);
  return data.map(debtRow);
}

/** Una deuda vigente por id (null si no existe, se anuló o es de otro). */
export async function getDebt(id: string): Promise<DebtRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debt_balances")
    .select("*")
    .eq("debt_id", id)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la deuda: ${error.message}`);
  return data ? debtRow(data) : null;
}

export type DebtPayment = {
  id: string;
  /** Lo que bajó la deuda, en su moneda. */
  amount: number;
  currency: Currency;
  /** Lo entregado en otra moneda (ADR 0019); null si fue en la de la deuda. */
  paidAmount: number | null;
  paidCurrency: Currency | null;
  paidAt: string;
  /** Si anotó un movimiento en «pago/cobro de deudas» (se borra junto con el pago). */
  withMovement: boolean;
};

/** Los pagos vigentes de una deuda, del más reciente al más viejo. */
export async function getDebtPayments(debtId: string): Promise<DebtPayment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debt_payments")
    .select("id, amount, currency, paid_amount, paid_currency, paid_at, transaction_id")
    .eq("debt_id", debtId)
    .is("deleted_at", null)
    .order("paid_at", { ascending: false });
  if (error) throw new Error(`No se pudieron leer los pagos: ${error.message}`);
  return data.map((p) => ({
    id: p.id,
    amount: Number(p.amount),
    currency: currency(p.currency),
    paidAmount: p.paid_amount === null ? null : Number(p.paid_amount),
    paidCurrency: p.paid_currency === null ? null : currency(p.paid_currency),
    paidAt: p.paid_at,
    withMovement: p.transaction_id !== null,
  }));
}

/** Lo pendiente por dirección, moneda y persona (`debt_pending_totals`), sobre todas las deudas. */
export type DebtTotal = {
  direction: DebtDirection;
  currency: Currency;
  counterpartyKey: string;
  remaining: number;
};

export async function getDebtTotals(): Promise<DebtTotal[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("debt_pending_totals").select("*");
  if (error) throw new Error(`No se pudieron leer los totales de deudas: ${error.message}`);
  return data.map((r) => ({
    direction: r.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
    currency: currency(r.currency),
    counterpartyKey: String(r.counterparty_key),
    remaining: Number(r.remaining),
  }));
}

/** El promedio de la diferencia de todos los cambios (`exchange_stats`); null si no hay. */
export type ExchangeStats = { exchanges: number; compared: number; average: number | null };

export async function getExchangeStats(): Promise<ExchangeStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("exchange_stats").select("*").maybeSingle();
  if (error) throw new Error(`No se pudo leer el promedio de los cambios: ${error.message}`);
  return {
    exchanges: Number(data?.exchanges ?? 0),
    compared: Number(data?.compared ?? 0),
    average: data?.avg_difference_pct == null ? null : Number(data.avg_difference_pct),
  };
}
