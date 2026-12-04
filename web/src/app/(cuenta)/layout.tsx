/**
 * Login, registro y vinculación: una columna angosta sin el menú del panel. La marca y el
 * emblema van en la cabecera de cada página (AuthHero).
 */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-6 pt-12 pb-8">
      {children}
    </main>
  );
}
