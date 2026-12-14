import Link from "next/link";
import { Suspense } from "react";

import { deleteEntryAction } from "@/app/actions";
import { DebtProgressBar } from "@/components/debt-progress";
import { DeleteButton, PayDebtForm } from "@/components/entry-forms";
import {
  Avatar,
  debtTitle,
  debtTone,
  MetaChip,
  Pill,
  statusLabel,
  Tip,
} from "@/components/debt-ui";
import { ChevronLeftIcon, TrashIcon } from "@/components/icons";
import { Card, Empty, LinkBanner, Loading, Notice } from "@/components/panel";
import {
  type DebtPayment,
  type DebtRow,
  getAccounts,
  getBalances,
  getDebt,
  getDebtPayments,
  getSession,
  requestNow,
} from "@/lib/data";
import { debtProgress } from "@/lib/entry";
import { CURRENCY_LABELS, formatAmount, formatDateTime } from "@/lib/format";

export const metadata = { title: "Deuda · Asistente de gastos" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Una deuda (Fase 14): pagarla o cobrarla con pay_debt, ver sus pagos y borrar los anotados por
 * error (delete_entry borra el pago con su movimiento), y anularla si no tiene pagos.
 */
export default function DebtPage({ searchParams }: PageProps<"/deudas/detalle">) {
  // El id va en ?id= (como /movimientos/editar): con una ruta [id] el menú, que lee
  // usePathname, no se podría prerenderizar.
  return (
    <div className="flex w-full flex-col gap-4">
      <header className="flex flex-col gap-3">
        <Link
          href="/deudas"
          className="flex w-fit items-center gap-1.5 rounded-full py-1 pr-2 text-sm font-semibold text-muted hover:text-foreground"
        >
          <ChevronLeftIcon className="size-4" />
          Volver a deudas
        </Link>
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight">Detalle de deuda</h1>
          <p className="text-sm text-muted">Abonos, historial de pagos y liquidación</p>
        </div>
      </header>
      <Suspense fallback={<Loading />}>
        <Debt searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function money(amount: number, debt: DebtRow) {
  return `${formatAmount(amount, debt.currency)} ${CURRENCY_LABELS[debt.currency]}`;
}

async function Debt({ searchParams }: Pick<PageProps<"/deudas/detalle">, "searchParams">) {
  const search = await searchParams;
  const raw = search.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const debt = id && UUID.test(id) ? await getDebt(id) : null;
  if (!debt) return <Empty>Esa deuda ya no existe o se anuló.</Empty>;
  const [accounts, balances, payments] = await Promise.all([
    getAccounts(),
    getBalances(),
    getDebtPayments(debt.id),
  ]);
  const iOwe = debt.direction === "i_owe";
  const back = `/deudas/detalle?id=${debt.id}`;

  const tone = debtTone(debt);
  const done = debt.status === "settled";
  const { paid, pct } = debtProgress(debt.amount, debt.remaining);

  return (
    <>
      {search.pagado ? (
        <Notice>
          {done
            ? "Guardado. La deuda quedó saldada."
            : `Guardado. Quedan ${money(debt.remaining, debt)}.`}
        </Notice>
      ) : null}
      <section
        aria-label="Resumen de la deuda"
        className={`flex flex-col gap-4 rounded-3xl border bg-[#181a20] p-5 sm:p-6 ${tone.border}`}
      >
        <div className="flex items-center gap-3">
          <Avatar name={debt.counterparty} tone={tone} size="size-12 text-lg" />
          <div className="flex flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-bold">{debt.counterparty}</span>
            <span className="text-xs text-muted">
              {iOwe ? `Le debes a ${debt.counterparty}` : `${debt.counterparty} te debe`}
            </span>
          </div>
          <Pill tone={tone}>{done ? statusLabel(debt) : iOwe ? "Pendiente" : "Por cobrar"}</Pill>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-[17px] font-bold">{debtTitle(debt)}</p>
          <p className="text-[28px] leading-tight font-extrabold tracking-tight sm:text-[32px]">
            {done ? (iOwe ? "Saldada" : "Cobrada") : `Quedan ${money(debt.remaining, debt)}`}
          </p>
          <p className="text-sm text-faint">Monto original: {money(debt.amount, debt)}</p>
        </div>
        <DebtProgressBar debt={debt} />
        <div className="flex flex-wrap gap-2">
          <MetaChip>Creada el {formatDateTime(debt.incurredAt, user.timezone)}</MetaChip>
          <MetaChip>{debt.description ?? "Sin descripción"}</MetaChip>
          <MetaChip>Moneda: {CURRENCY_LABELS[debt.currency]}</MetaChip>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-start">
        {done ? (
          <Card title="Deuda saldada">
            <p className="text-sm text-muted">
              {iOwe
                ? "Ya le pagaste todo. Si un pago se anotó por error, bórralo del historial."
                : "Ya te pagó todo. Si un cobro se anotó por error, bórralo del historial."}
            </p>
          </Card>
        ) : (
          <Card title={iOwe ? "Registrar abono o pago" : "Registrar cobro"}>
            <p className="-mt-2 text-sm text-muted">
              Saldo pendiente: {money(debt.remaining, debt)}
            </p>
            <PayDebtForm
              key={debt.remaining}
              debt={debt}
              accounts={accounts}
              rates={balances.map(({ currency, rateSource, rateFetchedAt }) => ({
                currency,
                rateSource,
                rateFetchedAt,
              }))}
              now={requestNow()}
            />
          </Card>
        )}

        <div className="flex flex-col gap-4">
          <Card title={`Historial de ${iOwe ? "pagos" : "cobros"} (${payments.length})`}>
            {payments.length === 0 ? (
              <p className="text-sm text-muted">
                Todavía no hay {iOwe ? "pagos" : "cobros"}. Cada abono aparece aquí.
              </p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label={iOwe ? "Pagos" : "Cobros"}>
                {payments.map((p) => (
                  <PaymentItem
                    key={p.id}
                    payment={p}
                    timeZone={user.timezone}
                    kindLabel={iOwe ? "pago" : "cobro"}
                    back={back}
                  />
                ))}
              </ul>
            )}
            <dl className="grid grid-cols-2 gap-3 rounded-[18px] bg-white/[0.04] p-4">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-faint">Total {iOwe ? "pagado" : "cobrado"}</dt>
                <dd className="text-[15px] font-extrabold">
                  {money(paid, debt)}{" "}
                  <span className="block text-xs font-semibold text-faint">({pct} %)</span>
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 border-l border-line pl-3">
                <dt className="text-xs text-faint">Falta</dt>
                <dd className="text-[15px] font-extrabold">
                  {money(debt.remaining, debt)}{" "}
                  <span className="block text-xs font-semibold text-faint">({100 - pct} %)</span>
                </dd>
              </div>
            </dl>
          </Card>

          {/* Con pagos no se anula (debt_has_payments): solo se ofrece sin ninguno. */}
          {payments.length === 0 ? (
            <DeleteButton
              action={deleteEntryAction.bind(null, "debt", debt.id, "/deudas?anulada=1")}
              label="Anular deuda"
              confirmText="¿Anular esta deuda? Desaparece de la lista y no se puede deshacer."
            />
          ) : null}
        </div>
      </div>

      <Tip>
        <strong className="text-foreground">Tip:</strong> puedes abonar por partes o liquidar todo
        de una vez. También puedes escribirle al bot:{" "}
        {iOwe
          ? `«le pagué 20 dólares a ${debt.counterparty}».`
          : `«${debt.counterparty} me pagó 20 dólares».`}
      </Tip>
    </>
  );
}

function PaymentItem({
  payment: p,
  timeZone,
  kindLabel,
  back,
}: {
  payment: DebtPayment;
  timeZone: string;
  kindLabel: string;
  back: string;
}) {
  const what = `${formatAmount(p.amount, p.currency)} ${CURRENCY_LABELS[p.currency]}`;
  return (
    <li className="flex items-center gap-3 rounded-[18px] border border-line bg-white/[0.03] px-3.5 py-3">
      <CheckCircleIcon className="size-6 flex-none text-positive" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-bold">
          {what}
          {p.paidAmount !== null && p.paidCurrency ? (
            <span className="text-sm font-semibold text-muted">
              {" "}
              · {formatAmount(p.paidAmount, p.paidCurrency)} {CURRENCY_LABELS[p.paidCurrency]}
            </span>
          ) : null}
        </span>
        <span className="text-xs text-faint">
          {formatDateTime(p.paidAt, timeZone)}
          {p.withMovement ? "" : " · sin movimiento"}
        </span>
      </div>
      <DeleteButton
        action={deleteEntryAction.bind(null, "debt_payment", p.id, back)}
        label={`Borrar ${kindLabel} de ${what}`}
        confirmText={
          p.withMovement
            ? `¿Borrar este ${kindLabel} de ${what}? La deuda vuelve a subir y se borra también su movimiento.`
            : `¿Borrar este ${kindLabel} de ${what}? La deuda vuelve a subir.`
        }
        className="grid size-11 flex-none place-items-center rounded-full bg-white/[0.08] text-muted hover:text-foreground disabled:opacity-60"
      >
        <TrashIcon className="size-[18px]" />
      </DeleteButton>
    </li>
  );
}

function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </svg>
  );
}
