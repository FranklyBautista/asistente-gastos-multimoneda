import { Suspense } from "react";

import { NewDebtForm, NewExchangeForm, NewTransactionForm } from "@/components/entry-forms";
import { Empty, LinkBanner, Loading, SubHeader } from "@/components/panel";
import { getAccounts, getBalances, getCategories, getSession, requestNow } from "@/lib/data";
import { ENTRY_TYPES, isEntryType } from "@/lib/entry";
import { localToday } from "@/lib/format";

export const metadata = { title: "Anotar · Asistente de gastos" };

const TITLES = {
  gasto: "Nuevo gasto",
  ingreso: "Nuevo ingreso",
  cambio: "Nuevo cambio",
  deuda: "Nueva deuda",
} as const;

// Los tipos son un conjunto fijo: conocer las rutas en el build deja que el menú (que lee
// usePathname) se prerenderice sin quedar fuera de <Suspense>, como en /moneda/[moneda].
export function generateStaticParams() {
  return Object.keys(ENTRY_TYPES).map((tipo) => ({ tipo }));
}

/** Formulario de registro manual: gasto, ingreso, cambio o deuda (create_* en la base). */
export default function NewEntryTypePage({ params }: PageProps<"/nuevo/[tipo]">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      {/* Los params se leen dentro del Suspense: fuera, bloquean el prerender (Cache Components). */}
      <Suspense fallback={<Loading />}>
        <Entry params={params} />
      </Suspense>
    </div>
  );
}

async function Entry({ params }: Pick<PageProps<"/nuevo/[tipo]">, "params">) {
  const { tipo } = await params;
  return (
    <>
      <SubHeader
        back="/nuevo"
        backLabel="Volver a qué anotar"
        title={isEntryType(tipo) ? TITLES[tipo] : "Anotar"}
      />
      <Form tipo={tipo} />
    </>
  );
}

async function Form({ tipo }: { tipo: string }) {
  if (!isEntryType(tipo)) {
    return (
      <Empty>
        No se reconoce qué se quiere anotar: elige {Object.values(ENTRY_TYPES).join(", ")}.
      </Empty>
    );
  }
  const { user } = await getSession();
  if (!user) return <LinkBanner />;
  const [accounts, categories, balances] = await Promise.all([
    getAccounts(),
    getCategories(),
    getBalances(),
  ]);
  const common = {
    // Solo lo que necesita el aviso de tasa vieja: ni saldos ni montos viajan al navegador.
    rates: balances.map(({ currency, rateSource, rateFetchedAt }) => ({
      currency,
      rateSource,
      rateFetchedAt,
    })),
    now: requestNow(),
    today: localToday(user.timezone),
    defaultCurrency: user.defaultCurrency,
  };

  if (tipo === "gasto" || tipo === "ingreso") {
    return (
      <NewTransactionForm
        {...common}
        kind={tipo === "gasto" ? "expense" : "income"}
        accounts={accounts}
        categories={categories}
      />
    );
  }
  if (tipo === "cambio") return <NewExchangeForm {...common} accounts={accounts} />;
  return <NewDebtForm {...common} categories={categories} />;
}
