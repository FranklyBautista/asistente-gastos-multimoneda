import Link from "next/link";

import {
  ArrowInIcon,
  ArrowOutIcon,
  ChevronRightIcon,
  LedgerIcon,
  SendIcon,
  SwapIcon,
} from "@/components/icons";
import { SubHeader } from "@/components/panel";

export const metadata = { title: "Anotar · Asistente de gastos" };

/** Usuario del bot (sin @), para ofrecer también anotar en Telegram. */
const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, "");

const OPTIONS = [
  { href: "/nuevo/gasto", label: "Gasto", hint: "Algo que pagaste", Icon: ArrowOutIcon },
  { href: "/nuevo/ingreso", label: "Ingreso", hint: "Plata que te entró", Icon: ArrowInIcon },
  { href: "/nuevo/cambio", label: "Cambio", hint: "De una moneda a otra", Icon: SwapIcon },
  { href: "/nuevo/deuda", label: "Deuda", hint: "Le debes o te deben", Icon: LedgerIcon },
] as const;

/** El «+» de la barra: qué anotar a mano (Fase 14), por si el bot de Telegram falla. */
export default function NewEntryPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <SubHeader back="/" backLabel="Volver al inicio" title="¿Qué quieres anotar?" />
      <ul className="flex flex-col gap-2.5">
        {OPTIONS.map(({ href, label, hint, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="glass flex items-center gap-3 rounded-[18px] px-4 py-3.5 hover:bg-white/[0.06]"
            >
              <span className="grid size-10 flex-none place-items-center rounded-full bg-chip">
                <Icon className="size-[18px]" />
              </span>
              <span className="flex flex-1 flex-col">
                <span className="text-[15px] font-bold">{label}</span>
                <span className="text-xs text-muted">{hint}</span>
              </span>
              <ChevronRightIcon className="size-4 text-faint" />
            </Link>
          </li>
        ))}
      </ul>
      {BOT ? (
        <a
          href={`https://t.me/${BOT}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 text-sm font-semibold text-muted hover:text-foreground"
        >
          <SendIcon className="size-4" strokeWidth={1.8} />O escríbeselo al bot en Telegram
        </a>
      ) : null}
    </div>
  );
}
