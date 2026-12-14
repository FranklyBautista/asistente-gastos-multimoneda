"use client";

import { startTransition, useActionState, useState } from "react";

import {
  createDebtAction,
  createExchangeAction,
  createTransactionAction,
  type FormState,
  payDebtAction,
} from "@/app/actions";
import type { Account, Category, DebtRow } from "@/lib/data";
import { type RateInfo, staleRateWarning } from "@/lib/entry";
import { CURRENCIES, CURRENCY_LABELS, type Currency, formatAmount, type Kind } from "@/lib/format";

/**
 * Formularios del registro manual (Fase 14): gasto, ingreso, cambio, deuda y pago. Cada uno
 * manda a una Server Action de actions.ts, que llama al RPC de la base. El aviso de tasa vieja
 * se calcula con `now` del servidor para que el HTML no cambie al hidratar.
 */

/** Categorías globales de la liquidación de deudas: se anotan desde la deuda, con «Pagar». */
const DEBT_CATEGORIES = ["pago de deudas", "cobro de deudas"];

const box =
  "rounded-[18px] border border-line bg-[linear-gradient(180deg,rgba(30,35,41,.9),rgba(20,22,27,.95))]";
const focusRing =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";
const chip =
  "grid h-9 place-items-center rounded-full bg-background px-3.5 text-[13px] font-semibold text-[#eaecef] " +
  "peer-checked:bg-accent peer-checked:font-bold peer-checked:text-on-accent " +
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent";

type Option = { value: string; label: string };

/** Opciones en píldoras (radios): controladas con `value`/`onChange` o libres con `defaultValue`. */
function Chips({
  legend,
  name,
  options,
  value,
  defaultValue,
  onChange,
}: {
  legend: string;
  name: string;
  options: Option[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <fieldset className={`${box} flex flex-col gap-2.5 px-4 pt-2.5 pb-3.5`}>
      <legend className="float-left mb-1 text-xs text-muted">{legend}</legend>
      <div className="clear-left flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="relative">
            <input
              type="radio"
              name={name}
              value={o.value}
              {...(onChange
                ? { checked: value === o.value, onChange: () => onChange(o.value) }
                : { defaultChecked: defaultValue === o.value })}
              className="peer absolute inset-0 cursor-pointer opacity-0"
            />
            <span className={chip}>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AmountInput({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: number;
}) {
  return (
    <label className={`${box} ${focusRing} flex flex-col gap-0.5 px-4 py-2.5`}>
      <span className="text-xs text-muted">{label}</span>
      <input
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        pattern="[0-9]+([.,][0-9]+)?"
        defaultValue={
          defaultValue === undefined ? undefined : String(defaultValue).replace(".", ",")
        }
        required
        className="h-9 bg-transparent text-2xl font-extrabold tracking-tight outline-none placeholder:text-faint"
      />
    </label>
  );
}

function TextInput({
  label,
  name,
  placeholder,
  required = false,
}: {
  label: string;
  name: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className={`${box} ${focusRing} flex flex-col gap-0.5 px-4 py-2.5`}>
      <span className="text-xs text-muted">{label}</span>
      <input
        name={name}
        maxLength={200}
        placeholder={placeholder}
        required={required}
        className="h-7 bg-transparent text-sm font-semibold outline-none placeholder:text-faint"
      />
    </label>
  );
}

/** Hoy por defecto y nunca en el futuro (la base también lo rechaza con invalid_date). */
function DateInput({ today }: { today: string }) {
  return (
    <label className={`${box} ${focusRing} flex flex-col gap-0.5 px-4 py-2.5`}>
      <span className="text-xs text-muted">Fecha</span>
      <input
        name="date"
        type="date"
        defaultValue={today}
        max={today}
        required
        className="h-7 bg-transparent text-sm font-semibold outline-none [color-scheme:dark]"
      />
    </label>
  );
}

function AccountSelect({
  label,
  name,
  accounts,
  value,
  onChange,
  empty,
}: {
  label: string;
  name: string;
  accounts: Account[];
  value: string;
  onChange: (value: string) => void;
  /** Texto de la opción vacía (por ejemplo «Sin movimiento»); sin él, no la hay. */
  empty?: string;
}) {
  return (
    <label className={`${box} ${focusRing} flex flex-col gap-0.5 px-4 py-2.5`}>
      <span className="text-xs text-muted">{label}</span>
      <select
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 bg-transparent text-sm font-semibold outline-none"
      >
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} · {CURRENCY_LABELS[a.currency]}
          </option>
        ))}
      </select>
    </label>
  );
}

function StaleNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="note" className="px-1 text-[13px] font-semibold text-warn">
      {text}
    </p>
  );
}

function Feedback({
  state,
  pending,
  label,
}: {
  state: FormState;
  pending: boolean;
  label: string;
}) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        className="btn-accent mt-2 h-[54px] w-full rounded-full text-[15px] font-bold disabled:opacity-60"
        disabled={pending}
      >
        {pending ? "Guardando…" : label}
      </button>
    </>
  );
}

type Common = { rates: RateInfo[]; now: number; today: string };

/**
 * Como useActionState, pero enviado desde onSubmit: con `<form action>` React vacía los campos
 * al terminar la acción, y si la base rechaza el formulario la persona perdería lo escrito.
 */
function useEntryForm(serverAction: (prev: FormState, formData: FormData) => Promise<FormState>) {
  const [state, action, pending] = useActionState<FormState, FormData>(serverAction, {});
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  }
  return { state, pending, onSubmit };
}

function firstOf(accounts: Account[], currency: Currency): string {
  return (accounts.find((a) => a.currency === currency) ?? accounts[0])?.id ?? "";
}

export function NewTransactionForm({
  kind,
  accounts,
  categories,
  defaultCurrency,
  rates,
  now,
  today,
}: Common & {
  kind: Kind;
  accounts: Account[];
  categories: Category[];
  defaultCurrency: Currency;
}) {
  const { state, pending, onSubmit } = useEntryForm(createTransactionAction.bind(null, kind));
  const [accountId, setAccountId] = useState(firstOf(accounts, defaultCurrency));
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? defaultCurrency;
  const options = categories.filter((c) => c.kind === kind && !DEBT_CATEGORIES.includes(c.name));

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <AccountSelect
        label="Cuenta (define la moneda)"
        name="account"
        accounts={accounts}
        value={accountId}
        onChange={setAccountId}
      />
      <AmountInput label={`Monto en ${CURRENCY_LABELS[currency]}`} name="amount" />
      <StaleNote text={staleRateWarning(rates, currency, now)} />
      <TextInput
        label="Concepto"
        name="description"
        required
        placeholder={kind === "expense" ? "almuerzo, pasaje, mercado…" : "sueldo, venta, regalo…"}
      />
      <Chips
        legend="Categoría"
        name="category"
        options={options.map((c) => ({ value: c.id, label: c.name }))}
        defaultValue={options[0]?.id}
      />
      <DateInput today={today} />
      <Feedback
        state={state}
        pending={pending}
        label={kind === "expense" ? "Guardar gasto" : "Guardar ingreso"}
      />
      <p className="text-center text-xs text-faint">
        El equivalente en USD se calcula con la tasa de ahora, como en el bot, aunque la fecha sea
        de otro día.
      </p>
    </form>
  );
}

export function NewExchangeForm({
  accounts,
  defaultCurrency,
  rates,
  now,
  today,
}: Common & { accounts: Account[]; defaultCurrency: Currency }) {
  const { state, pending, onSubmit } = useEntryForm(createExchangeAction);
  const [fromId, setFromId] = useState(firstOf(accounts, defaultCurrency));
  const from = accounts.find((a) => a.id === fromId);
  // La cuenta de destino no puede ser de la misma moneda (same_currency).
  const targets = accounts.filter((a) => a.currency !== from?.currency);
  const [toChoice, setToId] = useState("");
  const to = targets.find((a) => a.id === toChoice) ?? targets[0];
  const warnings = [from, to]
    .map((a) => (a ? staleRateWarning(rates, a.currency, now) : null))
    .filter((w): w is string => w !== null);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <AccountSelect
        label="Sale de"
        name="from"
        accounts={accounts}
        value={fromId}
        onChange={setFromId}
      />
      <AmountInput
        label={`Entregaste (${from ? CURRENCY_LABELS[from.currency] : ""})`}
        name="fromAmount"
      />
      <AccountSelect
        label="Entra a"
        name="to"
        accounts={targets}
        value={to?.id ?? ""}
        onChange={setToId}
      />
      <AmountInput
        label={`Recibiste (${to ? CURRENCY_LABELS[to.currency] : ""})`}
        name="toAmount"
      />
      {warnings.map((w) => (
        <StaleNote key={w} text={w} />
      ))}
      <DateInput today={today} />
      <Feedback state={state} pending={pending} label="Guardar cambio" />
      <p className="text-center text-xs text-faint">
        La tasa del cambio sale de los dos montos y se compara con la de referencia de ahora.
      </p>
    </form>
  );
}

export function NewDebtForm({
  categories,
  defaultCurrency,
  rates,
  now,
  today,
}: Common & { categories: Category[]; defaultCurrency: Currency }) {
  const { state, pending, onSubmit } = useEntryForm(createDebtAction);
  const [direction, setDirection] = useState("i_owe");
  const [currency, setCurrency] = useState<string>(defaultCurrency);
  const options = categories.filter(
    (c) => c.kind === "expense" && !DEBT_CATEGORIES.includes(c.name),
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Chips
        legend="¿Quién debe?"
        name="direction"
        options={[
          { value: "i_owe", label: "Yo debo" },
          { value: "owed_to_me", label: "Me deben" },
        ]}
        value={direction}
        onChange={setDirection}
      />
      <TextInput
        label={direction === "i_owe" ? "¿A quién le debes?" : "¿Quién te debe?"}
        name="counterparty"
        placeholder="Miguel"
        required
      />
      <Chips
        legend="Moneda"
        name="currency"
        options={CURRENCIES.map((c) => ({ value: c, label: CURRENCY_LABELS[c] }))}
        value={currency}
        onChange={setCurrency}
      />
      <AmountInput label={`Monto en ${CURRENCY_LABELS[currency as Currency]}`} name="amount" />
      <StaleNote text={staleRateWarning(rates, currency as Currency, now)} />
      <TextInput label="Concepto (opcional)" name="description" placeholder="préstamo, almuerzo…" />
      <Chips
        legend="Categoría (opcional)"
        name="category"
        options={[
          { value: "", label: "Ninguna" },
          ...options.map((c) => ({ value: c.id, label: c.name })),
        ]}
        defaultValue=""
      />
      <DateInput today={today} />
      <Feedback state={state} pending={pending} label="Guardar deuda" />
      <p className="text-center text-xs text-faint">
        La deuda no mueve tus saldos. Cuando se pague, usa «Pagar» en la deuda.
      </p>
    </form>
  );
}

export function PayDebtForm({
  debt,
  accounts,
  rates,
  now,
}: {
  debt: DebtRow;
  accounts: Account[];
  rates: RateInfo[];
  now: number;
}) {
  const { state, pending, onSubmit } = useEntryForm(payDebtAction.bind(null, debt.id));
  const [amount, setAmount] = useState(String(debt.remaining).replace(".", ","));
  // Por defecto, una cuenta de la moneda de la deuda: así el movimiento queda anotado.
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.currency === debt.currency)?.id ?? "",
  );
  const account = accounts.find((a) => a.id === accountId);
  const other = account && account.currency !== debt.currency ? account.currency : null;
  const iOwe = debt.direction === "i_owe";
  const label = CURRENCY_LABELS[debt.currency];
  // Atajos: la mitad (redondeada a los decimales de la moneda; COP no lleva) y todo lo que queda.
  const factor = debt.currency === "COP" ? 1 : 100;
  const half = Math.round((debt.remaining / 2) * factor) / factor;
  const shortcuts = [
    ...(half > 0 && half < debt.remaining ? [{ text: "Mitad", value: half }] : []),
    { text: iOwe ? "Liquidar" : "Todo", value: debt.remaining },
  ];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <label className={`${box} ${focusRing} flex flex-col gap-0.5 px-4 py-2.5`}>
          <span className="text-xs text-muted">{`${iOwe ? "Pagas" : "Te pagan"} (${label})`}</span>
          <span className="flex items-center gap-2">
            <input
              name="amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              pattern="[0-9]+([.,][0-9]+)?"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="h-10 min-w-0 flex-1 bg-transparent text-[28px] font-extrabold tracking-tight outline-none placeholder:text-faint"
            />
            <span className="text-sm font-bold text-muted">{label}</span>
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          {shortcuts.map(({ text, value }) => (
            <button
              key={text}
              type="button"
              onClick={() => setAmount(String(value).replace(".", ","))}
              className="h-8 rounded-full border border-line px-3 text-xs font-semibold text-muted hover:text-foreground"
            >
              {text}: {formatAmount(value, debt.currency)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <AccountSelect
          label={iOwe ? "¿De qué cuenta salió el dinero?" : "¿A qué cuenta entró el dinero?"}
          name="account"
          accounts={accounts}
          value={accountId}
          onChange={setAccountId}
          empty="Sin movimiento (se pagó por otra vía)"
        />
        {other ? (
          <AmountInput
            label={`${iOwe ? "Entregaste" : "Recibiste"} en ${CURRENCY_LABELS[other]}`}
            name="paidAmount"
          />
        ) : null}
        {account ? <StaleNote text={staleRateWarning(rates, account.currency, now)} /> : null}
      </div>
      <div className="flex flex-col gap-2">
        <Feedback state={state} pending={pending} label={iOwe ? "Guardar pago" : "Guardar cobro"} />
        <p className="text-center text-xs text-faint">
          {account
            ? `Se anota también un ${iOwe ? "gasto en «pago de deudas»" : "ingreso en «cobro de deudas»"} en ${account.name}.`
            : "Sin movimiento: la deuda baja, pero tus saldos no cambian."}
        </p>
      </div>
    </form>
  );
}

/**
 * Botón de borrar con confirmación del navegador. `action` es deleteEntryAction ya atada al
 * tipo, el id y la ruta de vuelta.
 */
export function DeleteButton({
  action: remove,
  label,
  confirmText,
  className = "",
  children,
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: string;
  confirmText: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(remove, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
      className="contents"
    >
      <button
        aria-label={label}
        title={label}
        disabled={pending}
        className={
          className ||
          "h-[54px] w-full rounded-full border border-line text-[15px] font-bold disabled:opacity-60"
        }
      >
        {children ?? label}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
