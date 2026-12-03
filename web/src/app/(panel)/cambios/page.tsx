import { Suspense } from "react";

import { deleteEntryAction } from "@/app/actions";
import { DeleteButton } from "@/components/entry-forms";
import { ArrowRightIcon, SendIcon, TrashIcon } from "@/components/icons";
import { Empty, LinkBanner, Loading, Notice } from "@/components/panel";
import { type ExchangeRow, getExchangeStats, getExchanges, getSession } from "@/lib/data";
import {
  CURRENCY_LABELS,
  type Currency,
  formatAmount,
  formatDateTime,
  formatPercent,
  formatRate,
} from "@/lib/format";

export const metadata = { title: "Cambios · Asistente de gastos" };

export default function ExchangesPage({ searchParams }: PageProps<"/cambios">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold tracking-tight">Cambios entre monedas</h1>
      <Suspense fallback={<Loading />}>
        <Exchanges searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/**
 * La tasa como se suele decir: unidades de la moneda débil por 1 de la fuerte.
 * `rate` está en "destino por 1 de origen" (effective_rate y reference_rate).
 */
function describeRate(rate: number, from: Currency, to: Currency): string {
  if (rate >= 1) return `${formatRate(rate)} ${CURRENCY_LABELS[to]} por ${CURRENCY_LABELS[from]}`;
  return `${formatRate(1 / rate)} ${CURRENCY_LABELS[from]} por ${CURRENCY_LABELS[to]}`;
}

async function Exchanges({ searchParams }: Pick<PageProps<"/cambios">, "searchParams">) {
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  // La lista trae los últimos 200 cambios; el promedio sale de la base sobre todos.
  const [exchanges, stats, search] = await Promise.all([
    getExchanges(),
    getExchangeStats(),
    searchParams,
  ]);
  const average = stats.average;

  return (
    <>
      {search.anotado ? <Notice>Cambio anotado.</Notice> : null}
      {search.borrado ? <Notice>Cambio borrado.</Notice> : null}
      {average !== null ? (
        <section
          aria-label="Diferencia promedio"
          className={
            // Verde solo cuando el promedio te favorece: un promedio en contra no se celebra.
            (average >= 0 ? "hero-accent" : "glass") + " flex flex-col gap-2 rounded-3xl p-5"
          }
        >
          <p className="text-[13px] font-semibold opacity-80">
            Diferencia promedio contra la tasa de referencia
          </p>
          <p className="flex flex-wrap items-baseline gap-x-2.5">
            <span
              className={
                "text-[40px] leading-tight font-extrabold tracking-tight " +
                (average >= 0 ? "text-positive" : "")
              }
            >
              {formatPercent(Number(average.toFixed(2)))}
            </span>
            <span className="text-[13px] font-semibold opacity-75">
              en {stats.compared} {stats.compared === 1 ? "cambio" : "cambios"}
            </span>
          </p>
          <p className="text-xs font-medium opacity-80">
            Positivo: recibiste más que con la tasa de referencia del momento. Negativo: menos.
          </p>
        </section>
      ) : null}

      <h2 className="text-[17px] font-bold">Historial</h2>
      {exchanges.length === 0 ? (
        <Empty>
          Todavía no registraste cambios. Anota uno con el botón + o en Telegram: «cambié 50 usdt a
          bs a 985».
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label="Cambios">
          {exchanges.map((e) => (
            <ExchangeItem key={e.id} exchange={e} timeZone={user.timezone} />
          ))}
        </ul>
      )}
      <p className="flex items-start gap-2 text-xs text-muted">
        <SendIcon className="mt-px size-4 flex-none" strokeWidth={1.8} />
        Para anotar un cambio, usa el botón + o escríbele al bot «cambié 50 usdt a bs a 985». El
        botón de la papelera borra un cambio anotado por error.
      </p>
    </>
  );
}

function ExchangeItem({ exchange: e, timeZone }: { exchange: ExchangeRow; timeZone: string }) {
  const diff = e.differencePct;
  const summary = `${formatAmount(e.fromAmount, e.fromCurrency)} ${CURRENCY_LABELS[e.fromCurrency]} → ${formatAmount(e.toAmount, e.toCurrency)} ${CURRENCY_LABELS[e.toCurrency]}`;
  return (
    <li className="glass flex flex-col gap-2.5 rounded-[18px] px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold">
          <span>
            {formatAmount(e.fromAmount, e.fromCurrency)} {CURRENCY_LABELS[e.fromCurrency]}
          </span>{" "}
          <span className="sr-only">→</span>{" "}
          <ArrowRightIcon className="size-4 text-accent" strokeWidth={2} />{" "}
          <span>
            {formatAmount(e.toAmount, e.toCurrency)} {CURRENCY_LABELS[e.toCurrency]}
          </span>
        </span>
        {diff !== null ? (
          <span
            className={
              "rounded-full px-2.5 py-1 text-xs font-bold " +
              (diff > 0
                ? "bg-positive/15 text-positive"
                : diff < 0
                  ? "bg-danger/15 text-[#ff7a8a]"
                  : "bg-white/10 text-muted")
            }
          >
            {formatPercent(diff)} {diff > 0 ? "a tu favor" : diff < 0 ? "en contra" : ""}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-0.5 text-xs text-muted sm:flex-row sm:justify-between sm:gap-4">
        <span>
          Tasa:{" "}
          <span className="font-semibold text-foreground">
            {describeRate(e.effectiveRate, e.fromCurrency, e.toCurrency)}
          </span>
          {e.referenceRate !== null
            ? ` · referencia: ${describeRate(e.referenceRate, e.fromCurrency, e.toCurrency)}`
            : " · sin tasa de referencia"}
        </span>
        <span className="flex items-center justify-between gap-3 text-faint">
          {formatDateTime(e.occurredAt, timeZone)} · {e.fromAccount} → {e.toAccount}
          <DeleteButton
            action={deleteEntryAction.bind(null, "exchange", e.id, "/cambios?borrado=1")}
            label={`Borrar el cambio de ${summary}`}
            confirmText={`¿Borrar el cambio de ${summary}? Sale de tus saldos y del historial.`}
            className="grid size-9 flex-none place-items-center rounded-full bg-white/[0.08] text-muted hover:text-foreground disabled:opacity-60"
          >
            <TrashIcon className="size-4" />
          </DeleteButton>
        </span>
      </div>
    </li>
  );
}
