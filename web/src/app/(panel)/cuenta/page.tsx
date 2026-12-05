import Link from "next/link";
import { Suspense } from "react";

import { DeleteAccountForm } from "@/components/account";
import { Loading } from "@/components/panel";
import { getSession } from "@/lib/data";

export const metadata = { title: "Tu cuenta · Asistente de gastos" };

/** Datos de la cuenta y borrarla. Se ve también sin vincular: esa cuenta también se borra. */
export default function AccountPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold tracking-tight">Tu cuenta</h1>
      <Suspense fallback={<Loading />}>
        <Account />
      </Suspense>
    </>
  );
}

async function Account() {
  const { email, user } = await getSession();
  return (
    <>
      <section className="glass flex flex-col gap-2 rounded-3xl p-5 text-sm">
        <p className="flex justify-between gap-4">
          <span className="text-muted">Correo</span>
          <span className="truncate font-semibold">{email}</span>
        </p>
        <p className="flex justify-between gap-4">
          <span className="text-muted">Telegram</span>
          <span className="font-semibold">
            {user?.isDemo ? "Cuenta demo" : user ? "Vinculada" : "Sin vincular"}
          </span>
        </p>
        <p className="pt-2 text-muted">
          Qué se guarda y quién lo procesa, en la{" "}
          <Link href="/privacidad" className="font-semibold text-foreground underline">
            política de privacidad
          </Link>
          .
        </p>
      </section>

      <section
        aria-labelledby="borrar"
        className="flex flex-col gap-4 rounded-3xl border border-danger/30 bg-danger/5 p-5"
      >
        <h2 id="borrar" className="text-lg font-bold">
          Borrar mi cuenta
        </h2>
        {user?.isDemo ? (
          <p className="text-sm text-muted">
            La cuenta demo no se puede borrar: es la misma para todos y se restaura sola cada hora.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">
              Se borran para siempre tu cuenta, tus cuentas de dinero, movimientos, cambios, deudas
              y topes{user ? ", y el vínculo con Telegram" : ""}. No se puede deshacer. Si vuelves a
              escribirle al bot, empiezas de cero.
            </p>
            <DeleteAccountForm />
          </>
        )}
      </section>
    </>
  );
}
