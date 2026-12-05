import type { TxQuery } from "./filters";
import { type Currency, isCurrency, isKind, type Kind, localToday } from "./format";
import type { PreferencesPatch } from "./preferences";
import { supabase } from "./supabase";

/**
 * Las mismas lecturas que la web (web/src/lib/data.ts), con el cliente de la app. Todo pasa
 * por la RLS de la sesión: solo devuelve datos de quien inició sesión. La app no calcula
 * dinero: saldos, equivalentes en USD y diferencias vienen de las vistas y funciones.
 */

function currency(value: unknown): Currency {
  if (!isCurrency(value)) throw new Error(`Moneda desconocida: ${String(value)}`);
  return value;
}

function kind(value: unknown): Kind {
  if (!isKind(value)) throw new Error(`Tipo de movimiento desconocido: ${String(value)}`);
  return value;
}

// ---- Usuario del bot vinculado ----

export type LinkedUser = {
  displayName: string | null;
  timezone: string;
  vesRateSource: string;
  defaultCurrency: Currency;
  /** Si el bot responde con contexto al anotar (/contexto). */
  contextReplies: boolean;
  /** Cuándo empezó a usar el bot (ISO). */
  createdAt: string;
  /** La cuenta demo de /descargar: no se puede borrar y se restaura cada hora. */
  isDemo: boolean;
};

/** null si la cuenta web todavía no está vinculada con Telegram (/vincular). */
export async function getLinkedUser(): Promise<LinkedUser | null> {
  const { data, error } = await supabase
    .from("users")
    .select(
      "display_name, timezone, ves_rate_source, default_currency, context_replies, created_at, is_demo",
    )
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el usuario: ${error.message}`);
  return data
    ? {
        displayName: data.display_name,
        timezone: data.timezone,
        vesRateSource: data.ves_rate_source,
        defaultCurrency: currency(data.default_currency),
        contextReplies: data.context_replies,
        createdAt: data.created_at,
        isDemo: data.is_demo,
      }
    : null;
}

/**
 * Borra la cuenta con `delete_my_account`: el usuario del bot con todo lo suyo y la cuenta de
 * Auth. Lanza el mensaje de la base (`demo_account` para la cuenta demo).
 */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw new Error(error.message);
}

/**
 * Cambia las preferencias con la RPC `update_preferences` (lo que no viene queda igual).
 * Lanza el mensaje de la base (ver preferences.ts).
 */
export async function updatePreferences(patch: PreferencesPatch): Promise<void> {
  const { error } = await supabase.rpc("update_preferences", {
    p_default_currency: patch.defaultCurrency,
    p_ves_rate_source: patch.vesRateSource,
    p_timezone: patch.timezone,
    p_context_replies: patch.contextReplies,
  });
  if (error) throw new Error(error.message);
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
  rateStale: boolean;
  /** Cuándo se guardó la tasa usada (ISO); null en USD o sin tasa. Avisa de una tasa vieja al anotar. */
  rateFetchedAt: string | null;
  /** La fuente del usuario que se reemplazó porque no tenía tasa fresca (solo Bs). */
  rateReplaced: string | null;
};

export async function getBalances(): Promise<Balance[]> {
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
      rateStale: Boolean(row.rate_stale),
      rateFetchedAt: row.rate_fetched_at,
      rateReplaced: row.rate_replaced,
    };
  });
}

/** Gastos e ingresos en USD entre dos días locales (incluidos), como la web. */
export async function getPeriodTotals(
  from: string,
  to: string,
): Promise<{ incomeUsd: number; expensesUsd: number }> {
  // Sumado en la base con period_totals (migración 20261127120000): sin tope de movimientos.
  const { data, error } = await supabase.rpc("period_totals", { p_from: from, p_to: to }).single();
  if (error) throw new Error(`No se pudieron leer los totales: ${error.message}`);
  return { incomeUsd: Number(data.income_usd), expensesUsd: Number(data.expenses_usd) };
}

export type AllTimeTotals = { firstDay: string; incomeUsd: number; expensesUsd: number };

/**
 * Todo lo que entró y todo lo que se gastó en USD desde el primer movimiento (sin los
 * borrados), en la zona del usuario. null si todavía no hay movimientos.
 */
export async function getAllTimeTotals(timeZone: string): Promise<AllTimeTotals | null> {
  const { data, error } = await supabase
    .from("transactions")
    .select("occurred_at")
    .is("deleted_at", null)
    .order("occurred_at")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el primer movimiento: ${error.message}`);
  if (!data) return null;
  const firstDay = new Intl.DateTimeFormat("en-CA", { timeZone }).format(
    new Date(data.occurred_at),
  );
  const totals = await getPeriodTotals(firstDay, localToday(timeZone));
  return { firstDay, ...totals };
}

// ---- Hábitos (Fase 12) ----

export type BudgetRow = { id: string; category: string; limitUsd: number; spentUsd: number };

/** Topes vigentes con lo gastado en el mes local en curso (vista `budget_progress`). */
export async function getBudgets(): Promise<BudgetRow[]> {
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
export async function getSpendingPace(): Promise<{
  windowDays: number | null;
  expensesUsd: number;
}> {
  const { data, error } = await supabase.rpc("spending_pace", { p_days: 90 });
  if (error) throw new Error(`No se pudo leer el ritmo de gasto: ${error.message}`);
  // Sin movimientos la función devuelve nulls aunque los tipos generados digan number.
  const row = data[0] as { window_days: number | null; expenses_usd: number | null } | undefined;
  return {
    windowDays: row?.window_days ?? null,
    expensesUsd: Number(row?.expenses_usd ?? 0),
  };
}

// ---- Movimientos ----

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

export type TransactionPage = { rows: TransactionRow[]; total: number; page: number };

export async function listTransactions(filters: TxQuery, page: number): Promise<TransactionPage> {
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
    page,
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

export type Category = { id: string; name: string; kind: Kind };

/** Categorías del sistema y del usuario, como `getCategories()` de la web. */
export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, kind")
    .order("kind")
    .order("name");
  if (error) throw new Error(`No se pudieron leer las categorías: ${error.message}`);
  return data.map((c) => ({ id: c.id, name: c.name, kind: kind(c.kind) }));
}

// ---- Edición (ADR 0014) ----

export type EditableTransaction = {
  id: string;
  kind: Kind;
  amount: number;
  currency: Currency;
  accountId: string;
  categoryId: string | null;
  description: string | null;
  occurredAt: string;
  /** Es el pago de una deuda vigente: edit_transaction lo rechaza con debt_linked. */
  debtLinked: boolean;
  /** La deuda de ese pago, para cambiarlo o borrarlo desde ella (pagar/[id]). */
  debtId: string | null;
};

/** Un movimiento para editar, como `getTransaction()` de la web; null si no existe. */
export async function getTransaction(id: string): Promise<EditableTransaction | null> {
  const { data, error } = await supabase
    .from("transactions")
    .select("id, kind, amount, currency, account_id, category_id, description, occurred_at")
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

export async function getAccounts(): Promise<Account[]> {
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, currency")
    .eq("archived", false)
    .order("currency")
    .order("name");
  if (error) throw new Error(`No se pudieron leer las cuentas: ${error.message}`);
  return data.map((a) => ({ id: a.id, name: a.name, currency: currency(a.currency) }));
}

/**
 * Guarda la edición con la RPC `edit_transaction`, que valida al dueño, recalcula el snapshot
 * en USD y deja cada cambio en `corrections`. Devuelve cuántos campos cambiaron; lanza el
 * mensaje de la base (ver edit-errors).
 */
export async function editTransaction(edit: {
  id: string;
  kind: Kind;
  amount: number;
  accountId: string;
  categoryId: string;
  /** El concepto nuevo; sin él la base lo deja como está (migración 20261204120000). */
  description?: string;
}): Promise<number> {
  const { data, error } = await supabase.rpc("edit_transaction", {
    p_id: edit.id,
    p_kind: edit.kind,
    p_amount: edit.amount,
    p_account_id: edit.accountId,
    p_category_id: edit.categoryId,
    p_description: edit.description,
  });
  if (error) throw new Error(error.message);
  return data;
}

// ---- Registro manual (Fase 14) ----
// Las altas y el borrado pasan por RPC security definer que validan al dueño y calculan el
// snapshot en USD con la misma tasa que el bot. Lanzan el mensaje de la base (ver entry.ts).

/** Si la tasa usada tenía más de 6 horas, para avisarlo después de guardar. */
export type Saved = { rateStale: boolean };

export async function createTransaction(entry: {
  kind: Kind;
  amount: number;
  accountId: string;
  categoryId: string;
  description: string;
  occurredAt?: string;
}): Promise<Saved> {
  const { data, error } = await supabase
    .rpc("create_transaction", {
      p_kind: entry.kind,
      p_amount: entry.amount,
      p_account_id: entry.accountId,
      p_category_id: entry.categoryId,
      p_description: entry.description,
      p_occurred_at: entry.occurredAt,
    })
    .single();
  if (error) throw new Error(error.message);
  return { rateStale: data.rate_stale };
}

export type SavedExchange = Saved & {
  effectiveRate: number;
  referenceRate: number | null;
  differencePct: number | null;
};

export async function createExchange(entry: {
  fromAccountId: string;
  toAccountId: string;
  fromAmount: number;
  toAmount: number;
  occurredAt?: string;
}): Promise<SavedExchange> {
  const { data, error } = await supabase
    .rpc("create_exchange", {
      p_from_account_id: entry.fromAccountId,
      p_to_account_id: entry.toAccountId,
      p_from_amount: entry.fromAmount,
      p_to_amount: entry.toAmount,
      p_occurred_at: entry.occurredAt,
    })
    .single();
  if (error) throw new Error(error.message);
  // Sin tasa de alguna moneda no hay referencia: llega null aunque los tipos digan number.
  const reference = data.reference_rate as number | null;
  const difference = data.difference_pct as number | null;
  return {
    rateStale: data.rate_stale,
    effectiveRate: Number(data.effective_rate),
    referenceRate: reference === null ? null : Number(reference),
    differencePct: difference === null ? null : Number(difference),
  };
}

export async function createDebt(entry: {
  direction: DebtRow["direction"];
  counterparty: string;
  currency: Currency;
  amount: number;
  description?: string;
  categoryId?: string;
  incurredAt?: string;
}): Promise<Saved> {
  const { data, error } = await supabase
    .rpc("create_debt", {
      p_direction: entry.direction,
      p_counterparty: entry.counterparty,
      p_currency: entry.currency,
      p_amount: entry.amount,
      p_description: entry.description,
      p_category_id: entry.categoryId,
      p_incurred_at: entry.incurredAt,
    })
    .single();
  if (error) throw new Error(error.message);
  return { rateStale: data.rate_stale };
}

export type DebtPaymentResult = Saved & { remaining: number; settled: boolean };

/**
 * Un pago de la deuda. Sin `accountId` solo baja la deuda; con cuenta también anota el
 * movimiento en «pago/cobro de deudas», y si la cuenta es de otra moneda hace falta
 * `paidAmount` (lo entregado en esa moneda, ADR 0019).
 */
export async function payDebt(payment: {
  debtId: string;
  amount: number;
  accountId?: string;
  paidAmount?: number;
}): Promise<DebtPaymentResult> {
  const { data, error } = await supabase
    .rpc("pay_debt", {
      p_debt_id: payment.debtId,
      p_amount: payment.amount,
      p_account_id: payment.accountId,
      p_paid_amount: payment.paidAmount,
    })
    .single();
  if (error) throw new Error(error.message);
  return {
    rateStale: data.rate_stale,
    remaining: Number(data.remaining),
    settled: data.status === "settled",
  };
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

export type EntryKind = "transaction" | "exchange" | "debt_payment" | "debt";

/** Borra lo anotado por error con las reglas del Deshacer del bot (delete_entry). */
export async function deleteEntry(kind: EntryKind, id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_entry", { p_kind: kind, p_id: id });
  if (error) throw new Error(error.message);
}

// ---- Gráficas ----

export type CategorySpending = { category: string; totalUsd: number; movements: number };
export type WeekSpending = { weekStart: string; expensesUsd: number; incomeUsd: number };
export type BolivarRate = { day: string; source: string; usdPerUnit: number };

/** Gasto en USD por categoría entre dos días locales (incluidos), de mayor a menor. */
export async function getSpendingByCategory(from: string, to: string): Promise<CategorySpending[]> {
  const { data, error } = await supabase.rpc("spending_by_category", { p_from: from, p_to: to });
  if (error) throw new Error(`No se pudo leer el gasto por categoría: ${error.message}`);
  return data.map((r) => ({
    category: r.category,
    totalUsd: Number(r.total_usd),
    movements: Number(r.movements),
  }));
}

export async function getSpendingByWeek(weeks: number): Promise<WeekSpending[]> {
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
  const { data, error } = await supabase.rpc("spending_by_month_category", {
    p_from: from,
    p_to: to,
  });
  if (error) throw new Error(`No se pudo leer el gasto por mes: ${error.message}`);
  return data.map((r) => ({ month: r.month, category: r.category, totalUsd: Number(r.total_usd) }));
}

/** Última tasa de cada día con la fuente del usuario. */
export async function getBolivarRates(days: number): Promise<BolivarRate[]> {
  const { data, error } = await supabase.rpc("bolivar_rates", { p_days: days });
  if (error) throw new Error(`No se pudo leer la tasa del bolívar: ${error.message}`);
  return data.map((r) => ({ day: r.day, source: r.source, usdPerUnit: Number(r.usd_per_unit) }));
}

// ---- Cambios entre monedas ----

export type ExchangeRow = {
  id: string;
  occurredAt: string;
  fromAmount: number;
  fromCurrency: Currency;
  toAmount: number;
  toCurrency: Currency;
  effectiveRate: number;
  referenceRate: number | null;
  differencePct: number | null;
};

export async function getExchanges(): Promise<ExchangeRow[]> {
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
    toAmount: Number(r.to_amount),
    toCurrency: currency(r.to_currency),
    effectiveRate: Number(r.effective_rate),
    referenceRate: r.reference_rate === null ? null : Number(r.reference_rate),
    differencePct: r.difference_pct === null ? null : Number(r.difference_pct),
  }));
}

// ---- Deudas ----

export type DebtRow = {
  id: string;
  direction: "i_owe" | "owed_to_me";
  counterparty: string;
  currency: Currency;
  amount: number;
  remaining: number;
  status: "open" | "partial" | "settled";
  description: string | null;
  incurredAt: string;
};

/** Deudas vigentes (sin las anuladas) desde `debt_balances`. */
export async function getDebts(): Promise<DebtRow[]> {
  const { data, error } = await supabase
    .from("debt_balances")
    .select("*")
    .order("incurred_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`No se pudieron leer las deudas: ${error.message}`);
  return data.map((r) => ({
    id: String(r.debt_id),
    direction: r.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
    counterparty: String(r.counterparty),
    currency: currency(r.currency),
    amount: Number(r.amount),
    remaining: Number(r.remaining),
    status: r.status === "settled" || r.status === "partial" ? r.status : "open",
    description: r.description,
    incurredAt: String(r.incurred_at),
  }));
}

/** Lo pendiente por dirección y moneda (`debt_pending_totals`), sobre todas las deudas. */
export type DebtTotal = {
  direction: DebtRow["direction"];
  currency: Currency;
  remaining: number;
};

export async function getDebtTotals(): Promise<DebtTotal[]> {
  const { data, error } = await supabase.from("debt_pending_totals").select("*");
  if (error) throw new Error(`No se pudieron leer los totales de deudas: ${error.message}`);
  return data.map((r) => ({
    direction: r.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
    currency: currency(r.currency),
    remaining: Number(r.remaining),
  }));
}

/** El promedio de la diferencia de todos los cambios (`exchange_stats`); null si no hay. */
export type ExchangeStats = { compared: number; average: number | null };

export async function getExchangeStats(): Promise<ExchangeStats> {
  const { data, error } = await supabase.from("exchange_stats").select("*").maybeSingle();
  if (error) throw new Error(`No se pudo leer el promedio de los cambios: ${error.message}`);
  return {
    compared: Number(data?.compared ?? 0),
    average: data?.avg_difference_pct == null ? null : Number(data.avg_difference_pct),
  };
}

// ---- Vinculación ----

/** Canjea el código de /vincular; lanza el código de error de la base (ver link-errors). */
export async function redeemLinkCode(code: string): Promise<void> {
  const { error } = await supabase.rpc("redeem_link_code", { p_code: code });
  if (error) throw new Error(error.message);
}
