/**
 * Errores de edit_transaction (migraciones 20261109120000_web_panel,
 * 20261123120000_edit_debt_linked y 20261204120000_concept_required, ADR 0014) traducidos
 * para la persona. La app móvil usa una copia exacta de este archivo
 * (mobile/src/lib/edit-errors.ts, vigilada por parity-test.ts).
 */
export const EDIT_ERRORS: Record<string, string> = {
  not_linked: "Vincula tu cuenta con Telegram antes de editar.",
  transaction_not_found: "Ese movimiento ya no existe o se deshizo.",
  account_not_found: "Esa cuenta no existe.",
  category_mismatch: "Elige una categoría que corresponda al tipo de movimiento.",
  invalid_amount: "El monto debe ser mayor que cero y menor que 100 billones.",
  invalid_kind: "Elige si es un gasto o un ingreso.",
  missing_concept:
    "Escribe en qué fue (por ejemplo, «almuerzo» o «pasaje»), no solo «gasto» o «ingreso».",
  rate_unavailable: "Todavía no hay tasa guardada para esa moneda; inténtalo más tarde.",
  debt_linked:
    "Es el pago de una deuda: si lo cambias aquí, la deuda quedaría descuadrada. Si es lo último que anotaste, deshazlo en el bot y anótalo de nuevo.",
};

export const DEBT_LINKED_MESSAGE = EDIT_ERRORS.debt_linked;

/** Tope de edit_transaction (migración 20261127120000_audit_fixes): 1e14 o más no cabe. */
export const MAX_AMOUNT = 1e14;

/** El mensaje de un error de la base (el código va dentro del texto), o uno genérico. */
export function editErrorMessage(message: string | undefined): string {
  const known = Object.keys(EDIT_ERRORS).find((code) => message?.includes(code));
  return known ? EDIT_ERRORS[known] : "No se pudo guardar. Inténtalo de nuevo.";
}
