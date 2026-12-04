import Link from "next/link";

import { AuthHero } from "@/components/auth-hero";
import { LinkForm } from "@/components/forms";

export const metadata = { title: "Vincular Telegram · Asistente de gastos" };

export default function LinkPage() {
  return (
    <section className="flex flex-1 flex-col gap-6">
      <AuthHero
        title="Vincular con Telegram"
        subtitle="Une tu cuenta web con la del bot para ver tus datos."
      />
      <div className="flex flex-col gap-3">
        <ol className="glass flex list-inside list-decimal flex-col gap-1.5 rounded-3xl px-5 py-4 text-left text-sm text-muted marker:font-bold marker:text-accent">
          <li>
            En Telegram, escríbele <span className="font-bold text-foreground">/vincular</span> al
            bot.
          </li>
          <li>Copia aquí el código que te responde. Vence en 10 minutos.</li>
        </ol>
      </div>
      <LinkForm />
      <Link
        className="mt-auto flex min-h-11 items-center justify-center text-sm font-bold text-accent"
        href="/"
      >
        Volver al inicio
      </Link>
    </section>
  );
}
