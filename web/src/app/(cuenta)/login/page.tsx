import { Suspense } from "react";

import { AuthHero } from "@/components/auth-hero";
import { AuthForm } from "@/components/forms";

export const metadata = { title: "Iniciar sesión · Asistente de gastos" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <section className="flex flex-1 flex-col gap-7">
      <AuthHero
        title={
          <>
            ¡Hola de <br />
            nuevo!
          </>
        }
        subtitle="Inicia sesión para ver tus finanzas."
      />
      <Suspense fallback={null}>
        <CallbackError searchParams={searchParams} />
      </Suspense>
      <AuthForm mode="login" />
    </section>
  );
}

/** /auth/callback manda aquí con ?error=confirmacion si el enlace del correo no sirvió. */
async function CallbackError({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  if (error !== "confirmacion") return null;
  return (
    <p role="alert" className="text-sm font-semibold text-danger">
      No se pudo confirmar el correo: el enlace venció o se abrió en otro navegador. Inicia sesión;
      si te lo pide, vuelve a registrarte para recibir un correo nuevo.
    </p>
  );
}
