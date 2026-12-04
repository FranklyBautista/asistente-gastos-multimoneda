import Link from "next/link";
import { Suspense } from "react";

import { deleteEntryAction } from "@/app/actions";
import { BalanceAroundCard } from "@/components/balance-around";
import { EditTransactionForm } from "@/components/edit-transaction";
import { DeleteButton } from "@/components/entry-forms";
import { ChevronLeftIcon } from "@/components/icons";
import { Empty, LinkBanner, Loading } from "@/components/panel";
import {
  getAccounts,
  getBalanceAround,
  getCategories,
  getSession,
  getTransaction,
} from "@/lib/data";
import { DEBT_PAYMENT_HINT } from "@/lib/entry";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Editar movimiento · Asistente de gastos" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditPage({ searchParams }: PageProps<"/movimientos/editar">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <header className="grid grid-cols-[44px_1fr_44px] items-center">
        <Link
          href="/movimientos"
          aria-label="Volver a movimientos"
          className="grid size-11 place-items-center rounded-full bg-white/[0.08] hover:bg-white/[0.14]"
        >
          <ChevronLeftIcon />
        </Link>
        <h1 className="text-center text-[17px] font-bold">Editar movimiento</h1>
      </header>
      <Suspense fallback={<Loading />}>
        <Editor searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Editor({ searchParams }: Pick<PageProps<"/movimientos/editar">, "searchParams">) {
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const raw = (await searchParams).id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  const transaction = id && UUID.test(id) ? await getTransaction(id) : null;
  if (!transaction) return <Empty>Ese movimiento no existe o ya se deshizo.</Empty>;
  // El saldo antes y después es un extra: si falla, el resto del detalle se ve igual.
  const balance = await getBalanceAround(transaction.id).catch(() => null);
  const balanceCard = balance ? <BalanceAroundCard balance={balance} /> : null;
  if (transaction.debtLinked) {
    return (
      <div className="flex flex-col gap-3">
        {balanceCard}
        <Empty>{DEBT_PAYMENT_HINT}</Empty>
        {transaction.debtId ? (
          <Link
            href={`/deudas/detalle?id=${transaction.debtId}`}
            className="btn-accent grid h-12 place-items-center rounded-full px-6 font-bold"
          >
            Ver la deuda
          </Link>
        ) : null}
      </div>
    );
  }
  const [accounts, categories] = await Promise.all([getAccounts(), getCategories()]);

  return (
    <>
      {transaction.description ? (
        <p className="-mt-1 text-center text-sm text-muted">{transaction.description}</p>
      ) : null}
      {balanceCard}
      <EditTransactionForm
        transaction={transaction}
        accounts={accounts}
        categories={categories}
        dateLabel={formatDateTime(transaction.occurredAt, user.timezone)}
      />
      <DeleteButton
        action={deleteEntryAction.bind(
          null,
          "transaction",
          transaction.id,
          "/movimientos?borrado=1",
        )}
        label="Borrar movimiento"
        confirmText="¿Borrar este movimiento? Sale de tus saldos y de la lista."
      />
      <p className="text-center text-xs text-faint">
        Si cambias la moneda, el equivalente en USD se recalcula con la tasa de cuando lo anotaste.
        Cada cambio queda como corrección y el bot lo usa como ejemplo.
      </p>
    </>
  );
}
