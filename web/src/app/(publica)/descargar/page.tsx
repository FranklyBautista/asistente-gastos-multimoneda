import type { Metadata } from "next";
import Image from "next/image";

import { DemoButton } from "@/components/account";
import { CurrencyIcon } from "@/components/currency";
import {
  ChatIcon,
  CodeIcon,
  DownloadIcon,
  LedgerIcon,
  LockIcon,
  PieIcon,
  SendIcon,
  SwapIcon,
} from "@/components/icons";
import { CURRENCIES, CURRENCY_LABELS } from "@/lib/format";
import { APK, DEMO, REPO_URL } from "@/lib/site";

const TITLE = "Asistente de gastos multimoneda";
const DESCRIPTION =
  "Anota tus gastos en Bs, COP, USD y USDT escribiéndole a un bot de Telegram como le hablarías a alguien, y míralos en la app Android y la web.";

export const metadata: Metadata = {
  title: `Descarga la app · ${TITLE}`,
  description: DESCRIPTION,
  alternates: { canonical: "/descargar" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/descargar",
    siteName: TITLE,
    locale: "es_VE",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** Página pública del proyecto: qué hace, cómo instalar el APK y con qué está hecho. */
export default function DownloadPage() {
  return (
    <div className="flex flex-col gap-24 pt-14 sm:pt-20">
      <Hero />
      <Screens />
      <Features />
      <Demo />
      <Install />
      <Stack />
      <ClosingCta />
    </div>
  );
}

function Hero() {
  return (
    <section className="grid items-center gap-12 md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col gap-6">
        <p className="text-[13px] font-bold tracking-wide text-faint uppercase">
          Bot de Telegram · App Android · Web
        </p>
        <h1 className="text-4xl leading-[1.08] font-extrabold tracking-tight text-balance sm:text-5xl">
          Tus gastos en cuatro monedas, anotados como hablas.
        </h1>
        <p className="max-w-xl text-lg text-muted">
          Le escribes al bot «almuerzo 12 dólares y taxi 20 mil pesos» y queda anotado en su moneda,
          con la tasa del momento. La app y la web te muestran todo junto.
        </p>
        <ul aria-label="Monedas" className="flex flex-wrap gap-2">
          {CURRENCIES.map((currency) => (
            <li
              key={currency}
              className="flex items-center gap-2 rounded-full bg-chip py-1.5 pr-3.5 pl-1.5 text-[13px] font-semibold"
            >
              <CurrencyIcon currency={currency} className="size-6" />
              {CURRENCY_LABELS[currency]}
            </li>
          ))}
        </ul>
        <DownloadButtons />
      </div>
      <ChatPreview />
    </section>
  );
}

function DownloadButtons() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <a
          href={APK.url}
          className="btn-accent flex h-13 items-center gap-2.5 rounded-full px-6 text-[15px] font-bold"
        >
          <DownloadIcon className="size-5" />
          Descargar para Android
        </a>
        <DemoButton className="glass flex h-13 items-center rounded-full px-6 text-[15px] font-semibold hover:border-white/20 disabled:opacity-60" />
      </div>
      <p className="text-[13px] text-faint">
        APK {APK.version} · {APK.sizeMb} MB · Android de 64 bits. En iPhone, prueba la versión web.
      </p>
    </div>
  );
}

/** Conversación de ejemplo con el formato real de las respuestas del bot. */
function ChatPreview() {
  return (
    <figure className="mx-auto w-full max-w-sm">
      <div className="hero-accent rounded-[2.25rem] p-2.5 shadow-[0_30px_80px_-30px_rgba(0,0,0,.9)]">
        <div className="flex flex-col gap-3 rounded-[1.75rem] bg-background px-4 pt-4 pb-6">
          <div className="flex items-center gap-3 border-b border-line pb-3">
            <span className="grid size-9 place-items-center rounded-full bg-chip text-accent-soft">
              <SendIcon className="size-4" />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-bold">Asistente de gastos</span>
              <span className="text-[11px] text-faint">bot</span>
            </span>
          </div>
          <Bubble from="me">almuerzo 12 dólares y taxi 20 mil pesos</Bubble>
          <Bubble from="bot">
            ✅ Anotado:
            <br />
            Gasto · 12,00 USD · Comida · almuerzo
            <br />
            Gasto · 20.000 COP · Transporte · taxi (≈ 5,12 USD)
            <br />
            📊 Comida: llevas 62,00 de 100,00 USD este mes; te quedan 38,00 USD para 12 días.
          </Bubble>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-[13px] text-faint">
        Ejemplo de conversación con el bot.
      </figcaption>
    </figure>
  );
}

function Bubble({ from, children }: { from: "me" | "bot"; children: React.ReactNode }) {
  return from === "me" ? (
    <p className="max-w-[85%] self-end rounded-[18px] rounded-br-md bg-accent-soft px-3.5 py-2 text-[13px] font-medium text-on-accent">
      {children}
    </p>
  ) : (
    <p className="max-w-[92%] self-start rounded-[18px] rounded-bl-md bg-chip px-3.5 py-2 text-[13px] leading-relaxed">
      {children}
    </p>
  );
}

/** Capturas en web/public/descargar: el panel web a tamaño de teléfono con la cuenta demo. */
const SCREENS = [
  {
    file: "inicio",
    title: "Inicio",
    alt: "Inicio: saldo total de 2.431 dólares repartido entre bolívares, pesos, dólares y USDT, con los ingresos y gastos del mes.",
  },
  {
    file: "movimientos",
    title: "Movimientos",
    alt: "Movimientos: lista filtrable por tipo y moneda, con un pasaje de 650 bolívares que equivale a 0,60 dólares.",
  },
  {
    file: "graficas",
    title: "Gráficas",
    alt: "Gráficas: gasto de los últimos 30 días por categoría, con comida primero.",
  },
  {
    file: "deudas",
    title: "Deudas",
    alt: "Deudas: Luisa te debe 180.000 pesos y le debes 40 dólares a Miguel, con 25 pendientes.",
  },
] as const;

function Screens() {
  return (
    <section aria-labelledby="capturas" className="flex flex-col gap-8">
      <SectionHeader id="capturas" title="Así se ve">
        Capturas de la cuenta demo en la versión web; la app Android tiene las mismas pantallas.
      </SectionHeader>
      <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0">
        {SCREENS.map((screen) => (
          <li key={screen.file} className="w-[62%] flex-none snap-center sm:w-auto">
            <figure className="flex flex-col gap-3">
              <Image
                src={`/descargar/${screen.file}.webp`}
                alt={screen.alt}
                width={824}
                height={1830}
                sizes="(min-width: 640px) 25vw, 62vw"
                className="rounded-[1.75rem] border border-line"
              />
              <figcaption className="text-center text-[13px] font-semibold text-muted">
                {screen.title}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FEATURES = [
  {
    icon: ChatIcon,
    title: "Escribe como hablas",
    text: "Varios gastos o ingresos en un mismo mensaje. Si la moneda no está clara («$» puede ser dólares o pesos), te pregunta con botones.",
  },
  {
    icon: PieIcon,
    title: "Cada moneda con su tasa",
    text: "Bs con BCV, paralelo o Binance P2P (tú eliges), pesos y USDT. Cada movimiento guarda la tasa del momento y ves todo consolidado en dólares.",
  },
  {
    icon: SwapIcon,
    title: "Cambios entre monedas",
    text: "«Cambié 50 USDT a Bs a 985»: guarda la tasa que te dieron y la compara con la de referencia, para que sepas cuánto ganaste o perdiste.",
  },
  {
    icon: LedgerIcon,
    title: "Deudas",
    text: "«Le debo 20 dólares a Miguel», «Luisa me debe 50 mil». Lleva lo pendiente por persona y moneda, y lo tacha cuando se paga.",
  },
  {
    icon: SendIcon,
    title: "Preguntas y resumen semanal",
    text: "Responde «¿cuánto gasté en comida este mes?» con tus datos. Cada domingo te manda un resumen con lo que ganaron o perdieron tus bolívares.",
  },
  {
    icon: LockIcon,
    title: "Topes, colchón y huella",
    text: "Topes por categoría, para cuántos días te alcanza lo que tienes y la app bloqueada con huella. El inicio se ve sin conexión.",
  },
] as const;

function Features() {
  return (
    <section aria-labelledby="funciones" className="flex flex-col gap-8">
      <SectionHeader id="funciones" title="Qué hace">
        Pensado para quien cobra en una moneda, gasta en otra y ahorra en una tercera.
      </SectionHeader>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="glass flex flex-col gap-3 rounded-3xl p-6">
            <span className="grid size-11 place-items-center rounded-[14px] bg-chip text-accent-soft">
              <Icon className="size-5" />
            </span>
            <h3 className="text-base font-bold">{title}</h3>
            <p className="text-sm leading-relaxed text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Cuenta demo: un clic en la web y el correo y la contraseña para la app. */
function Demo() {
  return (
    <section
      aria-labelledby="demo"
      className="glass grid gap-8 rounded-3xl p-6 sm:p-10 md:grid-cols-[1.2fr_1fr] md:items-center"
    >
      <div className="flex flex-col gap-4">
        <SectionHeader id="demo" title="Pruébala sin instalar nada">
          Una cuenta con dos meses y medio de gastos, cambios, deudas y topes de ejemplo. Puedes
          anotar, pagar y borrar: todo vuelve a como estaba cada hora.
        </SectionHeader>
        <p className="text-sm text-faint">
          Es pública y la usa cualquiera, así que no anotes nada real en ella.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        <DemoButton className="btn-accent flex h-13 w-full items-center justify-center rounded-full px-6 text-[15px] font-bold disabled:opacity-60" />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-[18px] bg-chip p-4 text-sm">
          <dt className="text-muted">Correo</dt>
          <dd className="font-mono font-semibold select-all">{DEMO.email}</dd>
          <dt className="text-muted">Contraseña</dt>
          <dd className="font-mono font-semibold select-all">{DEMO.password}</dd>
        </dl>
        <p className="text-[13px] text-faint">Los mismos datos sirven para entrar en la app.</p>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Descarga el APK desde el teléfono",
    text: `Toca «Descargar para Android». Son ${APK.sizeMb} MB y funciona en Android de 64 bits.`,
  },
  {
    title: "Permite instalar desde el navegador",
    text: "Al abrir el archivo, Android pide permiso para instalar apps de esa fuente. Actívalo y vuelve atrás.",
  },
  {
    title: "Si aparece Play Protect, instala igual",
    text: "La app no está en Google Play, por eso avisa. Toca «Más detalles» y luego «Instalar de todas formas».",
  },
  {
    title: "Entra con tu cuenta o con la demo",
    text: `La misma cuenta de la web. Para probarla con datos, usa ${DEMO.email} y la contraseña ${DEMO.password}.`,
  },
] as const;

function Install() {
  return (
    <section
      aria-labelledby="instalar"
      className="hero-accent grid gap-10 rounded-3xl p-6 sm:p-10 md:grid-cols-[1fr_1.3fr]"
    >
      <div className="flex flex-col gap-5">
        <SectionHeader id="instalar" title="Cómo instalarla">
          Es un APK fuera de Google Play, así que Android hace un par de preguntas antes de
          instalarlo.
        </SectionHeader>
        <p className="rounded-[18px] border border-warn/30 bg-warn/5 p-4 text-sm text-muted">
          <strong className="text-warn">El bot es por invitación.</strong> Por ahora solo responde a
          las cuentas de Telegram autorizadas; sin vincularlo, tu cuenta empieza vacía y anotas a
          mano. Para verla con datos, entra en la app con la cuenta demo.
        </p>
      </div>
      <ol className="flex flex-col gap-5">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span className="grid size-9 flex-none place-items-center rounded-full bg-accent-soft text-sm font-extrabold text-on-accent">
              {i + 1}
            </span>
            <div className="flex flex-col gap-1 pt-1.5">
              <h3 className="text-[15px] font-bold">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const LAYERS = [
  {
    title: "Donde escribes y miras",
    items: ["Telegram", "App Android (Expo)", "Web (Next.js en Vercel)"],
  },
  {
    title: "El bot, en Railway",
    items: ["Python: aiogram y FastAPI", "Gemini con salida estructurada", "Tasas cada hora"],
  },
  {
    title: "Los datos, en Supabase",
    items: ["Postgres con RLS por dueño", "Supabase Auth", "Respaldos cada noche"],
  },
] as const;

const STACK = [
  "Python 3.12",
  "aiogram",
  "FastAPI",
  "Gemini",
  "Postgres",
  "Supabase",
  "Next.js",
  "Tailwind",
  "Expo",
  "React Native",
  "pgTAP",
  "pytest",
  "Playwright",
  "Maestro",
  "GitHub Actions",
] as const;

function Stack() {
  return (
    <section aria-labelledby="como-esta-hecho" className="flex flex-col gap-8">
      <SectionHeader id="como-esta-hecho" title="Cómo está hecho">
        El bot escribe en la base con SQL explícito; la app y la web leen la misma base con la llave
        pública, y la seguridad la ponen las políticas de cada fila.
      </SectionHeader>
      <ol className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
        {LAYERS.map((layer, i) => (
          <li key={layer.title} className="contents">
            {i > 0 && (
              <span
                aria-hidden="true"
                className="self-center text-xl text-faint max-md:rotate-90 md:px-1"
              >
                →
              </span>
            )}
            <div className="glass flex flex-1 flex-col gap-3 rounded-3xl p-6">
              <h3 className="text-[13px] font-bold tracking-wide text-faint uppercase">
                {layer.title}
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm font-semibold">
                {layer.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
      <ul aria-label="Tecnologías" className="flex flex-wrap gap-2">
        {STACK.map((tech) => (
          <li key={tech} className="rounded-full bg-chip px-3.5 py-1.5 text-[13px] text-muted">
            {tech}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        La extracción con Gemini acierta 101 de 103 casos del set de evaluación, y cada cambio pasa
        por pruebas de la base, del bot, de la web y de la app en el CI.
      </p>
    </section>
  );
}

function ClosingCta() {
  return (
    <section className="flex flex-col items-center gap-6 text-center">
      <h2 className="text-3xl font-extrabold tracking-tight text-balance">
        Pruébala o mira el código
      </h2>
      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={APK.url}
          className="btn-accent flex h-13 items-center gap-2.5 rounded-full px-6 text-[15px] font-bold"
        >
          <DownloadIcon className="size-5" />
          Descargar el APK
        </a>
        <a
          href={REPO_URL}
          className="glass flex h-13 items-center gap-2.5 rounded-full px-6 text-[15px] font-semibold hover:border-white/20"
        >
          <CodeIcon className="size-5" />
          Ver el código en GitHub
        </a>
      </div>
    </section>
  );
}

function SectionHeader({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <header className="flex max-w-2xl flex-col gap-2">
      <h2 id={id} className="text-3xl font-extrabold tracking-tight">
        {title}
      </h2>
      <p className="text-muted">{children}</p>
    </header>
  );
}
