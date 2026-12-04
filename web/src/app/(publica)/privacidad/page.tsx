import type { Metadata } from "next";
import Link from "next/link";

import { REPO_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacidad · Asistente de gastos multimoneda",
  description: "Qué datos guarda el Asistente de gastos multimoneda, dónde y cómo borrarlos.",
  alternates: { canonical: "/privacidad" },
};

const UPDATED = "4 de diciembre de 2026";

/**
 * Política de privacidad. Si cambia lo que se guarda o a quién se le manda (otro proveedor
 * de LLM, analítica, otra región de Supabase), hay que actualizar esta página y UPDATED.
 */
export default function PrivacyPage() {
  return (
    <article className="flex max-w-2xl flex-col gap-10 pt-14 sm:pt-20">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Privacidad</h1>
        <p className="text-muted">
          El Asistente de gastos multimoneda es un proyecto personal y de código abierto, no una
          empresa. Esta página explica en palabras simples qué se guarda, quién lo procesa y cómo
          borrarlo. Última actualización: {UPDATED}.
        </p>
      </header>

      <Section title="Qué se guarda">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Tu cuenta:</strong> correo y contraseña (guardada cifrada, nadie puede leerla).
          </li>
          <li>
            <strong>Tu cuenta de Telegram, si la vinculas:</strong> su número de identificación y tu
            nombre en Telegram, para saber a quién responde el bot.
          </li>
          <li>
            <strong>Tus preferencias:</strong> moneda por defecto, fuente de la tasa del bolívar,
            zona horaria y si quieres contexto al anotar.
          </li>
          <li>
            <strong>Lo que anotas:</strong> gastos, ingresos, cambios entre monedas, deudas (con el
            nombre de la persona que escribes), pagos y topes. De lo que llega por el bot se guarda
            también el texto del mensaje, para poder corregirlo y deshacerlo.
          </li>
          <li>
            <strong>En el teléfono:</strong> la sesión y una copia del inicio para verlo sin
            conexión, cifradas en el llavero del sistema. La huella o el rostro los verifica
            Android; la app nunca los recibe.
          </li>
        </ul>
        <p>
          No hay publicidad, ni analítica, ni cookies de seguimiento. La web solo usa las cookies de
          la sesión.
        </p>
      </Section>

      <Section title="Quién lo procesa">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Supabase</strong> guarda la base de datos y las cuentas, en servidores de AWS en
            Estados Unidos (Ohio).
          </li>
          <li>
            <strong>Google Gemini</strong> lee cada mensaje que le escribes al bot para entender el
            monto, la moneda y la categoría, y redacta el resumen semanal con tus totales. Se usa el
            plan gratuito de la API: según sus condiciones, Google puede usar ese contenido para
            mejorar sus productos, y personas de Google pueden revisarlo. No le escribas al bot
            datos que no quieras compartir, como números de cuenta o contraseñas.
          </li>
          <li>
            <strong>Telegram</strong> transporta los mensajes entre tú y el bot, como cualquier
            chat.
          </li>
          <li>
            <strong>Railway</strong> (el bot) y <strong>Vercel</strong> (la web) alojan el código y
            guardan registros técnicos, como la dirección IP y la hora de cada visita. El bot no
            escribe el texto de tus mensajes en sus registros.
          </li>
        </ul>
        <p>
          Las tasas de cambio se consultan a DolarApi, Binance, ExchangeRate-API y CoinGecko sin
          mandarles nada tuyo. Tus datos no se venden ni se comparten con nadie más.
        </p>
      </Section>

      <Section title="Quién puede verlos">
        <p>
          Solo tú: la base de datos filtra cada fila por su dueño, así que tu sesión no puede leer
          lo de otra persona. El autor del proyecto administra la base y podría verlos, pero no lo
          hace salvo para resolver un error que tú le reportes.
        </p>
      </Section>

      <Section title="Cómo borrar tu cuenta">
        <p>
          Desde la web, en <strong>Tu cuenta</strong> (arriba a la derecha), o desde la app, en{" "}
          <strong>Perfil</strong>. Se borran en el momento tu cuenta, el vínculo con Telegram y todo
          lo que anotaste. No se puede deshacer.
        </p>
        <p>
          Lo único que tarda más son los respaldos: cada noche se guarda una copia cifrada de la
          base, que se elimina sola a los 30 días. Lo que Telegram y Google ya recibieron se rige
          por sus propias políticas.
        </p>
      </Section>

      <Section title="La cuenta demo">
        <p>
          La cuenta demo de la página de descarga es pública y la usa cualquiera: no anotes nada
          real en ella. Todo lo que se escribe ahí se borra cada hora.
        </p>
      </Section>

      <Section title="Dudas">
        <p>
          Puedes abrir un issue en el{" "}
          <a href={`${REPO_URL}/issues`} className="font-semibold text-foreground underline">
            repositorio de GitHub
          </a>
          ; es público, así que no pongas ahí datos personales. Y puedes revisar el{" "}
          <a href={REPO_URL} className="font-semibold text-foreground underline">
            código
          </a>{" "}
          para ver exactamente qué se guarda.
        </p>
        <p>
          <Link href="/descargar" className="font-semibold text-foreground underline">
            Volver a la página de la app
          </Link>
        </p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 leading-relaxed text-muted">
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      {children}
    </section>
  );
}
