import Link from "next/link";

export const metadata = {
  title: "Cuenta borrada · Asistente de gastos multimoneda",
  robots: { index: false },
};

/** A dónde llega quien acaba de borrar su cuenta (deleteAccountAction). */
export default function AccountDeletedPage() {
  return (
    <section className="flex max-w-xl flex-col gap-5 pt-20">
      <h1 className="text-3xl font-extrabold tracking-tight">Tu cuenta se borró</h1>
      <p className="text-muted">
        Se borraron tu cuenta, el vínculo con Telegram y todo lo que anotaste. Si quieres volver,
        puedes crear una cuenta nueva cuando quieras.
      </p>
      <Link
        href="/descargar"
        className="btn-accent grid h-13 place-items-center self-start rounded-full px-6 text-[15px] font-bold"
      >
        Ir a la página de la app
      </Link>
    </section>
  );
}
