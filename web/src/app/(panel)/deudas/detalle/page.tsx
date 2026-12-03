import { Suspense } from "react";

import { deleteEntryAction } from "@/app/actions";
import { DebtProgressBar } from "@/components/debt-progress";
import { DeleteButton, PayDebtForm } from "@/components/entry-forms";
import { TrashIcon } from "@/components/icons";
import { Card, Empty, LinkBanner, Loading, Notice, SubHeader } from "@/components/panel";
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
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <SubHeader back="/deudas" backLabel="Volver a deudas" title="Deuda" />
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

  return (
    <>
      {search.pagado ? (
        <Notice>
          {debt.status === "settled"
            ? "Guardado. La deuda quedó saldada."
            : `Guardado. Quedan ${money(debt.remaining, debt)}.`}
        </Notice>
      ) : null}
      <Card>
        <p className="text-[17px] font-bold">
          {iOwe
            ? `Le debes ${money(debt.amount, debt)} a ${debt.counterparty}`
            : `${debt.counterparty} te debe ${money(debt.amount, debt)}`}
        </p>
        {debt.description ? <p className="text-sm text-muted">{debt.description}</p> : null}
        <p className="text-sm font-bold text-warn">
          {debt.status === "settled"
            ? "Liquidada"
            : debt.status === "partial"
              ? `Quedan ${money(debt.remaining, debt)}`
              : "Pendiente"}
        </p>
        <DebtProgressBar debt={debt} />
      </Card>

      {debt.status !== "settled" ? (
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
      ) : null}

      {payments.length > 0 ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[17px] font-bold">{iOwe ? "Pagos" : "Cobros"}</h2>
          <ul className="flex flex-col gap-2.5" aria-label={iOwe ? "Pagos" : "Cobros"}>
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
        </section>
      ) : null}

      {/* Con pagos no se anula (debt_has_payments): solo se ofrece sin ninguno. */}
      {payments.length === 0 ? (
        <DeleteButton
          action={deleteEntryAction.bind(null, "debt", debt.id, "/deudas?anulada=1")}
          label="Anular deuda"
          confirmText="¿Anular esta deuda? Desaparece de la lista y no se puede deshacer."
        />
      ) : null}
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
    <li className="glass flex items-center gap-3 rounded-[18px] px-4 py-3">
      <div className="flex flex-1 flex-col gap-0.5">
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
