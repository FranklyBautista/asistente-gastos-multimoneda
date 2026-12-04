import type { DebtRow } from "@/lib/data";
import { debtProgress } from "@/lib/entry";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";

/**
 * Cuánto va pagado (o cobrado) de una deuda: barra y «Pagado 10,00 de 20,00 USD · 50 %». Lo que
 * te cobran es plata que entra y va en verde; lo que pagas, en el color claro del panel; una
 * deuda liquidada queda atenuada. Mismo cálculo que la app (debtProgress en entry.ts).
 */
export function DebtProgressBar({ debt }: { debt: DebtRow }) {
  const { paid, pct } = debtProgress(debt.amount, debt.remaining);
  const done = debt.status === "settled";
  const verb = debt.direction === "i_owe" ? "Pagado" : "Cobrado";
  const fill = done ? "bg-faint" : debt.direction === "owed_to_me" ? "bg-positive" : "bg-accent";
  const text = `${verb} ${formatAmount(paid, debt.currency)} de ${formatAmount(debt.amount, debt.currency)} ${CURRENCY_LABELS[debt.currency]}`;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="progressbar"
        aria-label={text}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct} %`}
        className="h-2 overflow-hidden rounded-full bg-chip"
      >
        <div className={`h-2 rounded-full ${fill}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-faint">
        {text} · {pct} %
      </p>
    </div>
  );
}
