import type { DebtRow } from "@/lib/data";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";

/**
 * Piezas comunes de Deudas (lista y detalle), las mismas que la app (mobile debt-ui.tsx): lo
 * que debes va en rojo suave, lo que te deben en verde y lo liquidado en gris; el resto sigue en
 * los grises del panel.
 */
export type Tone = { text: string; bg: string; ring: string; border: string };

const TONES = {
  i_owe: {
    text: "text-[#ff7a8a]",
    bg: "bg-danger/15",
    ring: "ring-danger/50",
    border: "border-danger/40",
  },
  owed_to_me: {
    text: "text-positive",
    bg: "bg-positive/15",
    ring: "ring-positive/50",
    border: "border-positive/40",
  },
  settled: { text: "text-muted", bg: "bg-white/10", ring: "ring-white/10", border: "border-line" },
} as const satisfies Record<string, Tone>;

export function directionTone(direction: DebtRow["direction"]): Tone {
  return TONES[direction];
}

export function debtTone(debt: Pick<DebtRow, "direction" | "status">): Tone {
  return debt.status === "settled" ? TONES.settled : TONES[debt.direction];
}

export function money(amount: number, currency: DebtRow["currency"]) {
  return `${formatAmount(amount, currency)} ${CURRENCY_LABELS[currency]}`;
}

/** «Le debes 20,00 USD a Miguel» / «Miguel te debe 20,00 USD». */
export function debtTitle(d: DebtRow) {
  const m = money(d.amount, d.currency);
  return d.direction === "i_owe"
    ? `Le debes ${m} a ${d.counterparty}`
    : `${d.counterparty} te debe ${m}`;
}

/** El estado corto de la píldora: lo que queda si ya hubo pagos. */
export function statusLabel(d: DebtRow) {
  if (d.status === "settled") return d.direction === "i_owe" ? "Liquidada" : "Cobrada";
  const base = d.direction === "i_owe" ? "Pendiente" : "Por cobrar";
  return d.status === "partial" ? `${base} · quedan ${money(d.remaining, d.currency)}` : base;
}

/** Círculo con la inicial de la persona y el aro del tono de la deuda. Decorativo. */
export function Avatar({
  name,
  tone,
  size = "size-11 text-[17px]",
}: {
  name: string;
  tone: Tone;
  size?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full bg-chip font-extrabold ring-2 ${tone.ring} ${size}`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export function Pill({ children, tone }: { children: React.ReactNode; tone: Tone }) {
  return (
    <span
      className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${tone.bg} ${tone.text}`}
    >
      {children}
    </span>
  );
}

/** Dato suelto en una cápsula gris (fecha, moneda, descripción). */
export function MetaChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-white/[0.06] px-2.5 py-1.5 text-xs font-semibold text-muted">
      {children}
    </span>
  );
}

/** Consejo al pie de la pantalla, con lo que se le puede escribir al bot. */
export function Tip({ children }: { children: React.ReactNode }) {
  return (
    <p className="glass flex items-start gap-2.5 rounded-[18px] px-4 py-3.5 text-[13px] leading-relaxed text-muted">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-px size-[18px] flex-none text-warn"
      >
        <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" />
      </svg>
      <span>{children}</span>
    </p>
  );
}
