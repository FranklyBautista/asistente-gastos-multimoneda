import { CurrencyIcon } from "@/components/currency";
import { ExchangeDollarIcon } from "@/components/icons";
import type { Currency } from "@/lib/format";

/**
 * Cabecera de login, registro y vinculación con el estilo oscuro de la referencia de diseño
 * (2026-12-02), igual que en la app: la marca arriba, título grande, subtítulo y un emblema a
 * la derecha (el ícono de la app en una órbita con tres monedas, como Inicio).
 */
export function AuthHero({ title, subtitle }: { title: React.ReactNode; subtitle: string }) {
  return (
    <header className="flex items-center gap-3 max-[360px]:flex-col-reverse max-[360px]:items-start">
      <div className="flex flex-1 flex-col gap-2">
        <p className="text-[13px] font-semibold tracking-wide text-faint">Asistente de gastos</p>
        <h1 className="text-[34px] leading-[1.15] font-extrabold tracking-tight">{title}</h1>
        <p className="text-[15px] leading-snug text-muted">{subtitle}</p>
      </div>
      <Emblem />
    </header>
  );
}

const SIZE = 124;
const RING = SIZE / 2 - 10;
const COIN = 26;
const ORBIT: { currency: Currency; angle: number }[] = [
  { currency: "USD", angle: -60 },
  { currency: "VES", angle: 75 },
  { currency: "USDT", angle: 190 },
];

/** Decorativo: el ícono en un círculo, la órbita punteada y tres monedas sobre ella. */
function Emblem() {
  return (
    <div aria-hidden="true" className="relative flex-none" style={{ width: SIZE, height: SIZE }}>
      <div className="absolute inset-0 rounded-full bg-white/[0.03]" />
      <div className="absolute inset-[10px] rounded-full border border-dashed border-white/[0.18]" />
      <div className="absolute inset-[32px] grid place-items-center rounded-full border border-line bg-chip">
        <ExchangeDollarIcon className="size-8 text-accent" strokeWidth={1.7} />
      </div>
      {ORBIT.map(({ currency, angle }) => {
        const rad = (angle * Math.PI) / 180;
        return (
          <span
            key={currency}
            className="absolute"
            style={{
              left: SIZE / 2 + RING * Math.cos(rad) - COIN / 2,
              top: SIZE / 2 + RING * Math.sin(rad) - COIN / 2,
            }}
          >
            <CurrencyIcon currency={currency} className="size-[26px]" />
          </span>
        );
      })}
    </div>
  );
}
