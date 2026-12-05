import Link from "next/link";

import { WalletIcon } from "@/components/icons";
import { REPO_URL } from "@/lib/site";

/**
 * Páginas públicas (se ven con o sin sesión, `OPEN_PATHS` en `proxy.ts`): marca arriba con el
 * botón para entrar al panel, y un pie con el repositorio.
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 pt-6 sm:px-8">
        <Link href="/descargar" className="flex items-center gap-2.5 text-sm font-bold">
          <span className="grid size-9 place-items-center rounded-xl border border-accent/40 bg-chip text-accent-soft">
            <WalletIcon className="size-[18px]" />
          </span>
          Asistente de gastos
        </Link>
        <Link
          href="/login"
          className="glass flex h-11 items-center rounded-full px-5 text-[13px] font-semibold text-muted hover:text-foreground"
        >
          Entrar
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 pb-16 sm:px-8">
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-8 text-[13px] text-faint sm:px-8">
          <p>Proyecto personal de Frankly Bautista · código abierto con licencia MIT.</p>
          <nav aria-label="Enlaces" className="flex gap-5">
            <a href={REPO_URL} className="hover:text-foreground">
              GitHub
            </a>
            <Link href="/login" className="hover:text-foreground">
              Versión web
            </Link>
            <Link href="/privacidad" className="hover:text-foreground">
              Privacidad
            </Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
