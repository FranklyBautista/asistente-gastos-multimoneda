import Link from "next/link";
import { Suspense } from "react";

import { DebtProgressBar } from "@/components/debt-progress";
import {
  Avatar,
  debtTitle,
  debtTone,
  directionTone,
  MetaChip,
  money,
  Pill,
  statusLabel,
  Tip,
} from "@/components/debt-ui";
import { ArrowInIcon, ChevronRightIcon, PlusIcon, WalletIcon } from "@/components/icons";
import { Chip, Empty, LinkBanner, Loading, Notice } from "@/components/panel";
import {
  type DebtDirection,
  type DebtRow,
  type DebtTotal,
  getDebts,
  getDebtTotals,
  getSession,
} from "@/lib/data";
import {
  CURRENCIES,
  CURRENCY_LABELS,
  type Currency,
  formatAmount,
  formatDateTime,
  isCurrency,
} from "@/lib/format";

export const metadata = { title: "Deudas · Asistente de gastos" };

type Search = Record<string, string | string[] | undefined>;
type Filters = { direction?: DebtDirection; currency?: Currency; person?: string };

function one(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v?.trim() || undefined;
}

/** Los filtros vienen de la URL: lo que no es válido se ignora. */
function parseFilters(search: Search): Filters {
  const direction = one(search.tipo);
  const currency = one(search.moneda);
  return {
    direction: direction === "i_owe" || direction === "owed_to_me" ? direction : undefined,
    currency: isCurrency(currency) ? currency : undefined,
    person: one(search.persona),
  };
}

function hrefFor(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.direction) params.set("tipo", filters.direction);
  if (filters.currency) params.set("moneda", filters.currency);
  if (filters.person) params.set("persona", filters.person);
  const query = params.toString();
  return query ? `/deudas?${query}` : "/deudas";
}

const DIRECTION_CHIPS = [
  { value: undefined, label: "Todas" },
  { value: "i_owe", label: "Debo" },
  { value: "owed_to_me", label: "Me deben" },
] as const;

export default function DebtsPage({ searchParams }: PageProps<"/deudas">) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold tracking-tight">Deudas</h1>
        <Link
          href="/nuevo/deuda"
          className="btn-accent flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold"
        >
          <PlusIcon className="size-4" />
          Nueva deuda
        </Link>
      </div>
      <Suspense fallback={<Loading />}>
        <Debts searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/**
 * Lo pendiente sumado por moneda original: nunca se mezclan monedas en un total. Sale de
 * `debt_pending_totals`, que suma todas las deudas en la base (la lista trae como mucho 500).
 */
function pendingByCurrency(rows: DebtTotal[]): [Currency, number][] {
  const totals = new Map<Currency, number>();
  for (const t of rows) totals.set(t.currency, (totals.get(t.currency) ?? 0) + t.remaining);
  return CURRENCIES.filter((c) => totals.has(c)).map((c) => [c, totals.get(c) ?? 0]);
}

async function Debts({ searchParams }: Pick<PageProps<"/deudas">, "searchParams">) {
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const search = await searchParams;
  const filters = parseFilters(search);
  const [all, totals] = await Promise.all([getDebts(), getDebtTotals()]);
  const people = [...new Map(all.map((d) => [d.counterpartyKey, d.counterparty])).entries()].sort(
    (a, b) => a[0].localeCompare(b[0]),
  );
  const debts = all.filter(
    (d) =>
      (!filters.direction || d.direction === filters.direction) &&
      (!filters.currency || d.currency === filters.currency) &&
      (!filters.person || d.counterpartyKey === filters.person),
  );
  const pending = debts.filter((d) => d.status !== "settled");
  const settled = debts.filter((d) => d.status === "settled");
  const shown = totals.filter(
    (t) =>
      (!filters.direction || t.direction === filters.direction) &&
      (!filters.currency || t.currency === filters.currency) &&
      (!filters.person || t.counterpartyKey === filters.person),
  );
  const owe = pendingByCurrency(shown.filter((t) => t.direction === "i_owe"));
  const owed = pendingByCurrency(shown.filter((t) => t.direction === "owed_to_me"));

  const open = all.filter((d) => d.status !== "settled");
  const oweCount = open.filter((d) => d.direction === "i_owe").length;
  const owedCount = open.length - oweCount;
  const counts = { undefined: open.length, i_owe: oweCount, owed_to_me: owedCount };
  const currencies = CURRENCIES.filter((c) => all.some((d) => d.currency === c));

  return (
    <>
      <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>Lo que debes y lo que te deben</span>
        <Pill tone={directionTone("i_owe")}>{oweCount} por pagar</Pill>
        <Pill tone={directionTone("owed_to_me")}>{owedCount} por cobrar</Pill>
      </div>
      {search.anotada ? <Notice>Deuda anotada.</Notice> : null}
      {search.anulada ? <Notice>Deuda anulada.</Notice> : null}
      <section aria-label="Total pendiente" className="grid gap-2.5 sm:grid-cols-2">
        <TotalCard
          title="Debes"
          caption="Por pagar"
          direction="i_owe"
          href={hrefFor({
            ...filters,
            direction: filters.direction === "i_owe" ? undefined : "i_owe",
          })}
          active={filters.direction === "i_owe"}
          totals={owe}
          count={oweCount}
          empty="No le debes nada a nadie."
        />
        <TotalCard
          title="Te deben"
          caption="Por cobrar"
          direction="owed_to_me"
          href={hrefFor({
            ...filters,
            direction: filters.direction === "owed_to_me" ? undefined : "owed_to_me",
          })}
          active={filters.direction === "owed_to_me"}
          totals={owed}
          count={owedCount}
          empty="Nadie te debe nada."
        />
      </section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <nav
          aria-label="Tipo de deuda"
          className="grid grid-cols-3 rounded-full border border-line bg-field p-1 sm:max-w-md lg:flex-none"
        >
          {DIRECTION_CHIPS.map(({ value, label }) => (
            <Chip
              key={label}
              solid
              href={hrefFor({ ...filters, direction: value })}
              active={filters.direction === value}
            >
              {label} ({counts[value ?? "undefined"]})
            </Chip>
          ))}
        </nav>

        {currencies.length > 1 ? (
          <nav
            aria-label="Moneda"
            className="scrollbar-none -mx-5 -my-1 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:px-0"
          >
            <Chip href={hrefFor({ ...filters, currency: undefined })} active={!filters.currency}>
              Todas
            </Chip>
            {currencies.map((c) => (
              <Chip
                key={c}
                href={hrefFor({ ...filters, currency: c })}
                active={filters.currency === c}
              >
                {CURRENCY_LABELS[c]}
              </Chip>
            ))}
          </nav>
        ) : null}
      </div>

      {people.length > 1 ? (
        <nav
          aria-label="Persona"
          className="scrollbar-none -mx-5 -my-1 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:px-0"
        >
          <Chip href={hrefFor({ ...filters, person: undefined })} active={!filters.person}>
            Todas las personas
          </Chip>
          {people.map(([key, name]) => (
            <PersonChip
              key={key}
              href={hrefFor({ ...filters, person: key })}
              active={filters.person === key}
              name={name}
              detail={personDetail(open.filter((d) => d.counterpartyKey === key))}
            />
          ))}
        </nav>
      ) : null}

      <h2 className="text-[17px] font-bold">Pendientes ({pending.length})</h2>
      {pending.length === 0 ? (
        <Empty>
          {all.length === 0
            ? "Todavía no anotaste deudas. Anota una con el botón + o en Telegram: «le debo 20 dólares a miguel»."
            : "No hay deudas pendientes con esos filtros."}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label="Deudas pendientes">
          {pending.map((d) => (
            <DebtItem key={d.id} debt={d} timeZone={user.timezone} />
          ))}
        </ul>
      )}

      {settled.length > 0 ? (
        <>
          <h2 className="text-[17px] font-bold">Liquidadas ({settled.length})</h2>
          <ul className="flex flex-col gap-2.5" aria-label="Deudas liquidadas">
            {settled.map((d) => (
              <DebtItem key={d.id} debt={d} timeZone={user.timezone} />
            ))}
          </ul>
        </>
      ) : null}

      <Tip>
        <strong className="text-foreground">Tip:</strong> toca una deuda para abonar, ver su
        historial de pagos o anularla. También puedes escribirle al bot: «le debo 20 dólares a
        miguel» o «le pagué a miguel».
      </Tip>
    </>
  );
}

/** Lo pendiente con una persona, por moneda: «Debes 14,00 USDT» o «Te debe 50.000 COP». */
function personDetail(open: DebtRow[]): string {
  if (open.length === 0) return "Al día";
  const parts = (["i_owe", "owed_to_me"] as const).flatMap((dir) => {
    const byCurrency = new Map<Currency, number>();
    for (const d of open.filter((x) => x.direction === dir)) {
      byCurrency.set(d.currency, (byCurrency.get(d.currency) ?? 0) + d.remaining);
    }
    if (byCurrency.size === 0) return [];
    const amounts = CURRENCIES.filter((c) => byCurrency.has(c))
      .map((c) => money(byCurrency.get(c) ?? 0, c))
      .join(" + ");
    return [`${dir === "i_owe" ? "Debes" : "Te debe"} ${amounts}`];
  });
  return parts.join(" · ");
}

function PersonChip({
  href,
  active,
  name,
  detail,
}: {
  href: string;
  active: boolean;
  name: string;
  detail: string;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={
        "flex h-12 flex-none items-center gap-2.5 rounded-full py-1 pr-4 pl-1.5 whitespace-nowrap " +
        (active ? "border border-accent bg-accent/15" : "glass hover:bg-white/[0.06]")
      }
    >
      <span
        aria-hidden="true"
        className="grid size-9 place-items-center rounded-full bg-background text-[13px] font-extrabold"
      >
        {name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[13px] font-bold">{name}</span>
        <span className="text-[11px] text-faint">{detail}</span>
      </span>
    </Link>
  );
}

function TotalCard({
  title,
  caption,
  direction,
  href,
  active,
  totals,
  count,
  empty,
}: {
  title: string;
  caption: string;
  direction: DebtDirection;
  href: string;
  active: boolean;
  totals: [Currency, number][];
  count: number;
  empty: string;
}) {
  const tone = directionTone(direction);
  const Icon = direction === "i_owe" ? WalletIcon : ArrowInIcon;
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={
        `flex min-w-0 flex-col gap-3 rounded-3xl border bg-[#181a20] px-4 py-4 transition-colors hover:bg-[#1e2329] sm:px-5 ${tone.border} ` +
        (active ? tone.bg : "")
      }
    >
      <div className="flex items-center gap-3">
        <span className={`grid size-10 place-items-center rounded-xl ${tone.bg} ${tone.text}`}>
          <Icon className="size-5" strokeWidth={1.8} />
        </span>
        <span className="flex flex-1 flex-col leading-tight">
          <span className="text-[15px] font-bold">{title}</span>
          <span className="text-xs text-faint">{caption}</span>
        </span>
        <ChevronRightIcon className="size-4 text-faint" />
      </div>
      {totals.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {totals.map(([c, amount]) => (
            <li
              key={c}
              className="text-lg leading-tight font-extrabold tracking-tight sm:text-[22px]"
            >
              {formatAmount(amount, c)}{" "}
              <span className="text-sm font-bold text-muted">{CURRENCY_LABELS[c]}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-auto text-xs text-faint">
        {count === 1 ? "1 pendiente" : `${count} pendientes`}
      </p>
    </Link>
  );
}

function DebtItem({ debt: d, timeZone }: { debt: DebtRow; timeZone: string }) {
  const done = d.status === "settled";
  const tone = debtTone(d);
  return (
    <li>
      <Link
        href={`/deudas/detalle?id=${d.id}`}
        className={
          "glass grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 rounded-[18px] px-4 py-3.5 hover:bg-white/[0.06] md:grid-cols-[auto_minmax(0,1.1fr)_minmax(0,1fr)_auto] md:gap-x-5 " +
          (done ? "opacity-80" : "")
        }
      >
        <Avatar name={d.counterparty} tone={tone} />
        <div className="flex min-w-0 flex-col gap-1">
          <span className={"text-[15px] font-bold " + (done ? "text-muted line-through" : "")}>
            {debtTitle(d)}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-faint">
            <MetaChip>
              <span className={done ? "line-through" : ""}>
                {d.description ?? "Sin descripción"}
              </span>
            </MetaChip>
            <span>
              {formatDateTime(d.incurredAt, timeZone)}
              {done && d.lastPaidAt ? ` · pagada el ${formatDateTime(d.lastPaidAt, timeZone)}` : ""}
            </span>
          </span>
        </div>
        <div className="col-span-3 col-start-1 flex flex-col gap-2 md:col-span-1 md:col-start-3 md:row-start-1">
          <Pill tone={tone}>{statusLabel(d)}</Pill>
          <DebtProgressBar debt={d} />
        </div>
        <span className="col-start-3 row-start-1 flex items-center gap-2 md:col-start-4">
          {done ? null : (
            <span
              className={
                "hidden rounded-full border px-3 py-1.5 text-xs font-bold sm:inline " +
                (d.direction === "i_owe" ? "border-line" : "border-positive/40 text-positive")
              }
            >
              {d.direction === "i_owe" ? "Abonar" : "Cobrar"}
            </span>
          )}
          <ChevronRightIcon className="size-4 text-faint" />
        </span>
      </Link>
    </li>
  );
}
