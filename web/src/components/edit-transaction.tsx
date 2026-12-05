"use client";

import { startTransition, useActionState, useState } from "react";

import { editTransaction, type FormState } from "@/app/actions";
import { ArrowInIcon, ArrowOutIcon, SendIcon } from "@/components/icons";
import type { Account, Category, EditableTransaction } from "@/lib/data";
import { CURRENCY_LABELS, type Kind, KIND_LABELS } from "@/lib/format";

/** Categorías globales de la liquidación de deudas (migración debt_categories). */
const DEBT_CATEGORIES = ["pago de deudas", "cobro de deudas"];

const field =
  "rounded-[18px] border border-line bg-[linear-gradient(180deg,rgba(30,35,41,.9),rgba(20,22,27,.95))]";

export function EditTransactionForm({
  transaction,
  accounts,
  categories,
  dateLabel,
}: {
  transaction: EditableTransaction;
  accounts: Account[];
  categories: Category[];
  /** Fecha y hora ya formateadas en la zona del usuario. */
  dateLabel: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    editTransaction.bind(null, transaction.id),
    {},
  );
  const [kind, setKind] = useState<Kind>(transaction.kind);
  const [accountId, setAccountId] = useState(transaction.accountId);
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? transaction.currency;
  // Las categorías de deudas solo las usa el bot al liquidar (ADR 0016): no se ofrecen, salvo
  // que el movimiento ya esté en una (el gasto que nació de pagar una deuda).
  const options = categories.filter(
    (c) =>
      c.kind === kind && (!DEBT_CATEGORIES.includes(c.name) || c.id === transaction.categoryId),
  );
  // Al cambiar de tipo, la categoría anterior deja de servir: se propone la primera.
  const current = options.some((c) => c.id === transaction.categoryId)
    ? (transaction.categoryId ?? undefined)
    : options[0]?.id;

  return (
    <form
      // Se envía desde onSubmit y no con `action`: React 19 reinicia el formulario al terminar
      // la acción y, si la base lo rechaza, el selector de cuenta (controlado) volvía a la
      // primera opción en pantalla y el siguiente envío cambiaba la cuenta sin querer.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => action(formData));
      }}
      className="flex flex-col gap-3"
    >
      <section className="flex flex-col items-center gap-3.5 rounded-3xl border border-accent/20 bg-[linear-gradient(180deg,#1e2329,#14161b)] p-5 shadow-[0_0_40px_-10px_rgba(0,0,0,.5),inset_0_1px_0_rgba(255,255,255,.05)]">
        <label htmlFor="monto" className="text-xs font-bold tracking-[.08em] text-muted uppercase">
          Monto
        </label>
        <div className="flex items-baseline justify-center gap-2 rounded-2xl px-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent">
          <span className="text-lg font-bold text-accent-soft">{CURRENCY_LABELS[currency]}</span>
          <input
            id="monto"
            className="max-w-[10ch] min-w-[2ch] bg-transparent text-[42px] [field-sizing:content] font-extrabold tracking-tight caret-accent outline-none [appearance:textfield] focus-visible:outline-none [&::-webkit-inner-spin-button]:appearance-none"
            name="amount"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            defaultValue={transaction.amount}
            required
          />
        </div>
        <fieldset className="grid w-full grid-cols-2 gap-2">
          <legend className="sr-only">Tipo</legend>
          {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
            <label key={k} className="relative">
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="peer absolute inset-0 cursor-pointer opacity-0"
              />
              <span className="flex h-[52px] items-center gap-2.5 rounded-full border border-line pr-3 pl-2.5 text-sm font-bold text-[#b7bdc6] peer-checked:border-transparent peer-checked:bg-[linear-gradient(140deg,#eaecef,#eaecef)] peer-checked:text-on-accent peer-checked:shadow-[0_8px_22px_-8px_rgba(0,0,0,.6)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                <span className="grid size-[30px] place-items-center rounded-full border-[1.5px] border-current">
                  {k === "income" ? (
                    <ArrowInIcon className="size-4" strokeWidth={2.2} />
                  ) : (
                    <ArrowOutIcon className="size-4" strokeWidth={2.2} />
                  )}
                </span>
                {KIND_LABELS[k]}
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <label
        className={`${field} flex flex-col gap-0.5 px-4 py-2.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent`}
      >
        <span className="text-xs text-muted">Concepto</span>
        <input
          name="description"
          defaultValue={transaction.description ?? ""}
          maxLength={200}
          required
          placeholder="almuerzo, pasaje, sueldo…"
          className="h-7 bg-transparent text-sm font-semibold outline-none placeholder:text-faint"
        />
      </label>
      {/* Fuera de la etiqueta: si no, «Concepto» nombraría también a este campo oculto. */}
      <input type="hidden" name="originalDescription" value={transaction.description ?? ""} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className={`${field} flex flex-col gap-0.5 px-4 py-2.5`}>
          <span className="text-xs text-muted">Fecha</span>
          <span className="text-sm font-semibold">{dateLabel}</span>
        </div>
        <label
          className={`${field} flex flex-col gap-0.5 px-4 py-2.5 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-accent`}
        >
          <span className="text-xs text-muted">Cuenta (define la moneda)</span>
          <select
            className="h-7 bg-transparent text-sm font-semibold outline-none"
            name="account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {CURRENCY_LABELS[a.currency]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset key={kind} className={`${field} flex flex-col gap-2.5 px-4 pt-2.5 pb-3.5`}>
        <legend className="float-left mb-1 text-xs text-muted">Categoría</legend>
        <div className="clear-left flex flex-wrap gap-2">
          {options.map((c) => (
            <label key={c.id} className="relative">
              <input
                type="radio"
                name="category"
                value={c.id}
                defaultChecked={c.id === current}
                className="peer absolute inset-0 cursor-pointer opacity-0"
              />
              <span className="grid h-9 place-items-center rounded-full bg-background px-3.5 text-[13px] font-semibold text-[#eaecef] peer-checked:bg-accent peer-checked:font-bold peer-checked:text-on-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                {c.name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {transaction.rawText ? (
        <figure className="m-0 flex items-start gap-2.5 rounded-[18px] border border-dashed border-accent/25 px-4 py-3 text-muted">
          <SendIcon className="mt-0.5 size-[18px] flex-none" strokeWidth={1.8} />
          <figcaption className="flex flex-col gap-0.5 text-xs">
            Lo que escribiste en Telegram
            <span className="text-sm font-semibold text-foreground">«{transaction.rawText}»</span>
          </figcaption>
        </figure>
      ) : null}

      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        className="btn-accent mt-2 h-[54px] w-full rounded-full text-[15px] font-bold disabled:opacity-60"
        disabled={pending}
      >
        {pending ? "Guardando…" : "Guardar cambios"}
      </button>
    </form>
  );
}
