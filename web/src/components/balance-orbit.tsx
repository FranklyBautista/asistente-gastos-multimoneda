import Link from "next/link";
import { Fragment } from "react";

import { CURRENCY_ACCENT, CurrencyIcon } from "@/components/currency";
import type { Balance } from "@/lib/data";
import { CURRENCIES, CURRENCY_LABELS, type Currency, formatUsd } from "@/lib/format";

/** Saldo de todas las cuentas de una moneda y su parte del consolidado. */
export type CurrencyGroup = {
  currency: Currency;
  balance: number;
  /** null si ninguna cuenta de la moneda tiene tasa todavía. */
  balanceUsd: number | null;
  /** Porcentaje del consolidado (0–100), o null si no suma. */
  share: number | null;
};

export function groupByCurrency(balances: Balance[], totalUsd: number): CurrencyGroup[] {
  return CURRENCIES.flatMap((currency) => {
    const accounts = balances.filter((b) => b.currency === currency);
    if (accounts.length === 0) return [];
    const priced = accounts.filter((b) => b.balanceUsd !== null);
    const balanceUsd = priced.length ? priced.reduce((s, b) => s + (b.balanceUsd ?? 0), 0) : null;
    return [
      {
        currency,
        balance: accounts.reduce((s, b) => s + b.balance, 0),
        balanceUsd,
        share:
          totalUsd > 0 && balanceUsd !== null && balanceUsd > 0
            ? Math.min(100, (balanceUsd / totalUsd) * 100)
            : null,
      },
    ];
  });
}

/** Ángulos (grados, 0 = derecha, sentido horario) de cada burbuja alrededor del centro. */
function angles(n: number): number[] {
  // Con 4 monedas: Bs arriba a la izquierda, COP arriba a la derecha, USD y USDT abajo.
  if (n === 4) return [-135, -45, 135, 45];
  return Array.from({ length: n }, (_, i) => -90 + (i * 360) / n);
}

// Medidas en % del lado del contenedor (cuadrado). Órbita 38,5 + radio de burbuja 11,5 = 50: el
// borde de afuera cabe en la caja en cualquier punto de la vuelta, así no hay scroll horizontal.
const ORBIT_RADIUS = 38.5;
const BUBBLE_SIZE = 23;

/** Segundos que tarda una burbuja en dar la vuelta completa al centro (igual que la app). */
const ORBIT_SECONDS = 30;

/**
 * El consolidado en una burbuja central con cada moneda orbitando alrededor, como en la app:
 * una vuelta cada 30 s en sentido horario, con CSS puro (`orbit-spin` en globals.css). Cada
 * moneda es un enlace a su detalle (`/moneda/VES`): su saldo y sus movimientos.
 */
export function BalanceOrbit({ groups, totalUsd }: { groups: CurrencyGroup[]; totalUsd: number }) {
  const positions = angles(groups.length);

  return (
    <nav
      aria-label="Saldo por moneda"
      className="orbit-track @container relative mx-auto aspect-square w-full max-w-[420px]"
      style={{ "--orbit-r": `${ORBIT_RADIUS}cqw` } as React.CSSProperties}
    >
      {/* Órbita punteada. */}
      <span
        aria-hidden="true"
        className="absolute rounded-full border border-dashed border-white/15"
        style={{ inset: `${50 - ORBIT_RADIUS}%` }}
      />

      {/* Centro: el consolidado. */}
      <div className="orbit-core absolute inset-[22%] flex flex-col items-center justify-center rounded-full px-[6%] text-center">
        <span className="text-[clamp(11px,3.4cqw,14px)] font-semibold text-muted">Saldo total</span>
        <span
          className="text-[clamp(21px,8.3cqw,36px)] leading-tight font-extrabold tracking-tight"
          data-testid="total-usd"
        >
          {formatUsd(totalUsd)}
        </span>
        <span className="text-[clamp(10px,3.1cqw,13px)] text-faint">consolidado en USD</span>
      </div>

      {/*
       * Una burbuja por moneda. La key vuelve a montarlas juntas si cambian las monedas, para
       * que arranquen a la vez y se mantengan repartidas.
       */}
      <Fragment key={groups.map((g) => g.currency).join()}>
        {groups.map((g, i) => {
          const angle = positions[i];
          // El ángulo inicial sale de adelantar la animación: un retraso negativo la empieza
          // ya avanzada esa fracción de la vuelta.
          const delay = -((((angle % 360) + 360) % 360) / 360) * ORBIT_SECONDS;
          return (
            // La envoltura se traslada por la órbita; el enlace adentro es la burbuja y se
            // agranda al pasar el mouse sin moverse de su punto.
            <span
              key={g.currency}
              className="orbit-spin absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{
                width: `${BUBBLE_SIZE}cqw`,
                height: `${BUBBLE_SIZE}cqw`,
                // Posición quieta (sin animación o con "reducir movimiento").
                transform: `rotate(${angle}deg) translateX(var(--orbit-r)) rotate(${-angle}deg)`,
                animationDelay: `${delay}s`,
              }}
            >
              <Link
                href={`/moneda/${g.currency}`}
                className="orbit-bubble flex size-full flex-col items-center justify-center gap-[3%] rounded-full transition-transform duration-200 hover:scale-105 active:scale-95"
                style={{ "--acc": CURRENCY_ACCENT[g.currency] } as React.CSSProperties}
              >
                <CurrencyIcon currency={g.currency} className="size-[36%]" />
                <span className="text-[clamp(11px,3.4cqw,14px)] leading-none font-bold">
                  {g.currency === "VES" ? "VES / Bs" : CURRENCY_LABELS[g.currency]}
                  <span className="sr-only">: ver saldo y movimientos</span>
                </span>
                {g.share !== null ? (
                  <span className="text-[clamp(9px,2.7cqw,11px)] leading-none font-semibold text-muted">
                    {Math.round(g.share)}%
                  </span>
                ) : null}
              </Link>
            </span>
          );
        })}
      </Fragment>
    </nav>
  );
}
