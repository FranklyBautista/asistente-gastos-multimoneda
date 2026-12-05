"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/data";
import { EDIT_ERRORS, MAX_AMOUNT, editErrorMessage } from "@/lib/edit-errors";
import { type DayChoice, dayToOccurredAt, ENTRY_ERRORS, entryErrorMessage } from "@/lib/entry";
import type { Kind } from "@/lib/format";
import { CODE_PATTERN, linkErrorMessage, normalizeCode } from "@/lib/link-errors";
import { DEMO } from "@/lib/site";
import { DELETE_ACCOUNT_WORD } from "@/lib/account";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; notice?: string };

function credentials(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const { email, password } = credentials(formData);
  if (!email || !password) return { error: "Escribe tu correo y tu contraseña." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return error.code === "email_not_confirmed"
      ? { error: "Confirma tu correo antes de entrar: revisa tu bandeja de entrada." }
      : { error: "Correo o contraseña incorrectos." };
  }
  redirect("/");
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const { email, password } = credentials(formData);
  if (!email) return { error: "Escribe tu correo." };
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };
  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) {
    return error.code === "weak_password"
      ? { error: "Esa contraseña es muy débil; prueba con una más larga." }
      : { error: "No se pudo crear la cuenta. Revisa el correo e inténtalo de nuevo." };
  }
  // Con la confirmación de correo activa (Supabase nube) no hay sesión hasta confirmar.
  if (!data.session) {
    return {
      notice: "Te enviamos un correo para confirmar la cuenta. Ábrelo y luego inicia sesión.",
    };
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** «Entrar a la demo» de /descargar: la cuenta pública con datos de ejemplo (`DEMO`). */
export async function signInDemo(): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(DEMO);
  if (error) {
    return { error: "La demo no está disponible ahora mismo. Prueba de nuevo en unos minutos." };
  }
  redirect("/");
}

/**
 * Borra la cuenta con delete_my_account (usuario del bot con todo lo suyo y la cuenta de
 * Auth) y cierra la sesión solo en este navegador: en Auth la cuenta ya no existe.
 */
export async function deleteAccountAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (
    String(formData.get("confirm") ?? "")
      .trim()
      .toUpperCase() !== DELETE_ACCOUNT_WORD
  ) {
    return { error: `Escribe ${DELETE_ACCOUNT_WORD} para confirmar.` };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    return error.message === "demo_account"
      ? { error: "La cuenta demo no se puede borrar: se restaura sola cada hora." }
      : { error: "No se pudo borrar la cuenta. Inténtalo de nuevo." };
  }
  await supabase.auth.signOut({ scope: "local" });
  redirect("/cuenta-borrada");
}

export async function redeemCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = normalizeCode(String(formData.get("code") ?? ""));
  if (!CODE_PATTERN.test(code)) {
    return { error: "El código tiene 8 letras y números, como K7MP4XQ2." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("redeem_link_code", { p_code: code });
  if (error) return { error: linkErrorMessage(error.message) };
  redirect("/");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Edita un movimiento con la RPC `edit_transaction`, que valida que sea de la sesión,
 * recalcula el snapshot en USD y deja cada cambio en `corrections` (ADR 0014).
 */
export async function editTransaction(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!UUID.test(id)) return { error: EDIT_ERRORS.transaction_not_found };
  const kind = String(formData.get("kind") ?? "");
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."));
  const account = String(formData.get("account") ?? "");
  const category = String(formData.get("category") ?? "");
  if (!Number.isFinite(amount) || amount <= 0 || amount >= MAX_AMOUNT) {
    return { error: EDIT_ERRORS.invalid_amount };
  }
  if (!UUID.test(account)) return { error: EDIT_ERRORS.account_not_found };
  if (!UUID.test(category)) return { error: EDIT_ERRORS.category_mismatch };
  // El concepto solo se manda si cambió: así los movimientos viejos con «gasto» o «ingreso»
  // se pueden editar sin tocarlo (migración 20261204120000). Vacío no vale: es obligatorio.
  const clean = (s: string) => s.trim().replace(/\s+/g, " ");
  const description = clean(String(formData.get("description") ?? ""));
  if (!description) return { error: EDIT_ERRORS.missing_concept };
  const changed = description !== clean(String(formData.get("originalDescription") ?? ""));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("edit_transaction", {
    p_id: id,
    p_kind: kind,
    p_amount: amount,
    p_account_id: account,
    p_category_id: category,
    p_description: changed ? description : undefined,
  });
  if (error) return { error: editErrorMessage(error.message) };
  redirect(`/movimientos?editado=${data}`);
}

// ---- Registro manual (Fase 14) ----
// Cada alta va por un RPC security definer que valida al dueño y calcula el snapshot en USD con
// la misma tasa que el bot; aquí solo se leen los campos, se resuelve la fecha y se traducen
// los errores (entry.ts, copia exacta del de la app).

const CURRENCY_CODES = ["VES", "COP", "USD", "USDT"];

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

/** Un monto escrito «12,50» o «12.50»; null si no es mayor que cero y menor que el tope. */
function amountOf(formData: FormData, key: string): number | null {
  const raw = text(formData, key);
  const value = Number(raw.replace(",", "."));
  return raw !== "" && Number.isFinite(value) && value > 0 && value < MAX_AMOUNT ? value : null;
}

/** La fecha del selector en la zona del usuario: hoy va vacía y un día pasado guarda la hora actual. */
async function occurredAtOf(formData: FormData): Promise<DayChoice> {
  const { user } = await getSession();
  const day = text(formData, "date");
  if (!day) return { ok: true, occurredAt: undefined };
  return dayToOccurredAt(day, user?.timezone ?? "America/Caracas");
}

export async function createTransactionAction(
  kind: Kind,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const amount = amountOf(formData, "amount");
  const account = text(formData, "account");
  const category = text(formData, "category");
  const description = text(formData, "description");
  if (amount === null) return { error: ENTRY_ERRORS.invalid_amount };
  if (!UUID.test(account)) return { error: ENTRY_ERRORS.account_not_found };
  if (!UUID.test(category)) return { error: ENTRY_ERRORS.category_mismatch };
  if (!description) return { error: ENTRY_ERRORS.missing_concept };
  const when = await occurredAtOf(formData);
  if (!when.ok) return { error: when.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transaction", {
    p_kind: kind,
    p_amount: amount,
    p_account_id: account,
    p_category_id: category,
    p_description: description,
    p_occurred_at: when.occurredAt,
  });
  if (error) return { error: entryErrorMessage(error.message) };
  redirect(`/movimientos?anotado=${kind}`);
}

export async function createExchangeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const from = text(formData, "from");
  const to = text(formData, "to");
  const fromAmount = amountOf(formData, "fromAmount");
  const toAmount = amountOf(formData, "toAmount");
  if (!UUID.test(from) || !UUID.test(to)) {
    return { error: "Elige la cuenta de la que sale y la que recibe." };
  }
  if (fromAmount === null || toAmount === null) return { error: ENTRY_ERRORS.invalid_amount };
  const when = await occurredAtOf(formData);
  if (!when.ok) return { error: when.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_exchange", {
    p_from_account_id: from,
    p_to_account_id: to,
    p_from_amount: fromAmount,
    p_to_amount: toAmount,
    p_occurred_at: when.occurredAt,
  });
  if (error) return { error: entryErrorMessage(error.message) };
  redirect("/cambios?anotado=1");
}

export async function createDebtAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const direction = text(formData, "direction");
  const counterparty = text(formData, "counterparty");
  const debtCurrency = text(formData, "currency");
  const amount = amountOf(formData, "amount");
  const category = text(formData, "category");
  if (direction !== "i_owe" && direction !== "owed_to_me") {
    return { error: ENTRY_ERRORS.invalid_direction };
  }
  if (!counterparty) return { error: ENTRY_ERRORS.invalid_counterparty };
  if (!CURRENCY_CODES.includes(debtCurrency)) return { error: ENTRY_ERRORS.invalid_currency };
  if (amount === null) return { error: ENTRY_ERRORS.invalid_amount };
  if (category && !UUID.test(category)) return { error: ENTRY_ERRORS.category_mismatch };
  const when = await occurredAtOf(formData);
  if (!when.ok) return { error: when.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_debt", {
    p_direction: direction,
    p_counterparty: counterparty,
    p_currency: debtCurrency,
    p_amount: amount,
    p_description: text(formData, "description") || undefined,
    p_category_id: category || undefined,
    p_incurred_at: when.occurredAt,
  });
  if (error) return { error: entryErrorMessage(error.message) };
  redirect("/deudas?anotada=1");
}

/**
 * Un pago de la deuda. Sin cuenta solo baja la deuda; con cuenta también anota el movimiento,
 * y si la cuenta es de otra moneda hace falta lo entregado en esa moneda (ADR 0019).
 */
export async function payDebtAction(
  debtId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!UUID.test(debtId)) return { error: ENTRY_ERRORS.debt_not_found };
  const amount = amountOf(formData, "amount");
  const account = text(formData, "account");
  if (amount === null) return { error: ENTRY_ERRORS.invalid_amount };
  if (account && !UUID.test(account)) return { error: ENTRY_ERRORS.account_not_found };
  const paid = text(formData, "paidAmount") ? amountOf(formData, "paidAmount") : undefined;
  if (paid === null) return { error: ENTRY_ERRORS.invalid_paid_amount };

  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_debt", {
    p_debt_id: debtId,
    p_amount: amount,
    p_account_id: account || undefined,
    p_paid_amount: account ? paid : undefined,
  });
  if (error) return { error: entryErrorMessage(error.message) };
  redirect(`/deudas/detalle?id=${debtId}&pagado=1`);
}

const ENTRY_KINDS = ["transaction", "exchange", "debt_payment", "debt"] as const;

/**
 * Borra lo anotado por error con delete_entry (las reglas del Deshacer del bot) y vuelve a
 * `back`, que solo puede ser una ruta del panel.
 */
export async function deleteEntryAction(
  kind: (typeof ENTRY_KINDS)[number],
  id: string,
  back: string,
): Promise<FormState> {
  if (!ENTRY_KINDS.includes(kind) || !UUID.test(id)) return { error: ENTRY_ERRORS.invalid_entry };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_entry", { p_kind: kind, p_id: id });
  if (error) return { error: entryErrorMessage(error.message) };
  redirect(/^\/(?!\/)[\w/?=&-]*$/.test(back) ? back : "/");
}
