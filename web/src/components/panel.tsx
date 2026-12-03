import Link from "next/link";

import { ArrowInIcon, CategoryIcon, ChevronLeftIcon, SendIcon } from "@/components/icons";

/** Encabezado de una pantalla interna: volver a la izquierda y el título al centro. */
export function SubHeader({
  back,
  backLabel,
  title,
}: {
  back: string;
  backLabel: string;
  title: string;
}) {
  return (
    <header className="mx-auto grid w-full max-w-md grid-cols-[44px_1fr_44px] items-center">
      <Link
        href={back}
        aria-label={backLabel}
        className="grid size-11 place-items-center rounded-full bg-white/[0.08] hover:bg-white/[0.14]"
      >
        <ChevronLeftIcon />
      </Link>
      <h1 className="text-center text-[17px] font-bold">{title}</h1>
    </header>
  );
}

/** Aviso verde de «listo» arriba de una lista (anotado, borrado, pagado). */
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-2xl border border-accent/25 bg-accent/10 px-4 py-3 text-sm font-semibold text-accent-soft"
    >
      {children}
    </p>
  );
}

/** Lo que ve una cuenta web que todavía no está unida a Telegram. */
export function LinkBanner() {
  return (
    <div className="glass flex flex-col gap-4 rounded-3xl p-5 text-sm">
      <span className="grid size-11 place-items-center rounded-2xl border border-accent/30 bg-chip text-accent-soft">
        <SendIcon />
      </span>
      <p className="text-base">Tu cuenta web todavía no está unida a tu cuenta de Telegram.</p>
      <Link
        href="/vincular"
        className="btn-accent grid h-12 place-items-center rounded-full px-6 font-bold sm:self-start"
      >
        Vincular con Telegram
      </Link>
    </div>
  );
}

/**
 * Esqueleto mientras llegan los datos: la forma de las pantallas del panel (un bloque
 * grande y filas), para que el contenido no salte al aparecer. El texto es para lectores.
 */
export function Loading() {
  const block = "rounded-3xl bg-white/[0.05] motion-safe:animate-pulse";
  return (
    <div role="status" className="flex flex-col gap-2.5">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden="true" className={`${block} h-36`} />
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true" className={`${block} h-[72px] rounded-[18px]`} />
      ))}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`glass flex flex-col gap-3 rounded-3xl p-5 ${className}`}>
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="text-base font-bold">{title}</h2> : null}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

/** Cuadro del ícono de una categoría, como en las filas de movimientos. */
export function CategoryBadge({ name, income = false }: { name: string | null; income?: boolean }) {
  return (
    <span className="grid size-10 flex-none place-items-center rounded-xl border border-accent/20 bg-accent/[0.08] text-accent-soft">
      {income && !name ? (
        <ArrowInIcon className="size-[18px]" strokeWidth={1.8} />
      ) : (
        <CategoryIcon name={name} className="size-[18px]" strokeWidth={1.8} />
      )}
    </span>
  );
}

/** Píldora de filtro: enlace (GET) con estado activo. */
export function Chip({
  href,
  active,
  children,
  solid = false,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  /** Activo en blanco sólido (segmentos) en vez de borde blanco (monedas). */
  solid?: boolean;
}) {
  const on = solid
    ? "bg-accent font-bold text-on-accent shadow-[0_6px_18px_-6px_rgba(0,0,0,.6)]"
    : "border border-accent bg-accent/15 font-bold text-accent-soft";
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={
        "grid h-10 flex-none place-items-center rounded-full px-4 text-[13px] whitespace-nowrap " +
        (active
          ? on
          : solid
            ? "font-semibold text-muted hover:text-foreground"
            : "glass font-semibold")
      }
    >
      {children}
    </Link>
  );
}
