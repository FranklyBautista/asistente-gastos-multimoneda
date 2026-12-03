import { ArrowRightIcon } from "@/components/icons";
import type { BalanceAround } from "@/lib/data";
import { CURRENCY_LABELS, formatAmount } from "@/lib/format";

/**
 * El apartado «Saldo en Bs» del detalle de un movimiento: cuánto había de esa moneda justo
 * antes y cuánto quedó, con todas las cuentas de la moneda (como en Inicio). Igual que en la app.
 */
export function BalanceAroundCard({ balance }: { balance: BalanceAround }) {
  const label = CURRENCY_LABELS[balance.currency];
  return (
    <section
      aria-label={`Saldo en ${label}`}
      className="glass flex flex-col gap-2 rounded-[18px] px-4 py-3"
    >
      <h2 className="text-xs font-semibold text-muted">Saldo en {label}</h2>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex flex-col">
          <span className="text-xs text-faint">Antes</span>
          <span className="text-[15px] font-bold text-muted">
            {formatAmount(balance.before, balance.currency)}
          </span>
        </p>
        <ArrowRightIcon className="size-4 text-faint" strokeWidth={2} />
        <p className="flex flex-col">
          <span className="text-xs text-faint">Después</span>
          <span className="text-[15px] font-extrabold">
            {formatAmount(balance.after, balance.currency)}{" "}
            <span className="text-sm font-bold text-muted">{label}</span>
          </span>
        </p>
      </div>
      <p className="text-xs text-faint">Todas tus cuentas en {label}, con lo anotado hasta hoy.</p>
    </section>
  );
}
