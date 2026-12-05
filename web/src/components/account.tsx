"use client";

import { useActionState, useState } from "react";

import { deleteAccountAction, type FormState, signInDemo } from "@/app/actions";
import { DELETE_ACCOUNT_WORD } from "@/lib/account";

/**
 * Borrar la cuenta: hay que escribir la palabra para que el botón se active, así no se borra
 * con un toque distraído. No se puede deshacer.
 */
export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccountAction, {});
  const [word, setWord] = useState("");
  const ready = word.trim().toUpperCase() === DELETE_ACCOUNT_WORD;
  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="confirm" className="text-sm text-muted">
        Escribe <strong className="text-foreground">{DELETE_ACCOUNT_WORD}</strong> para confirmar
      </label>
      <input
        id="confirm"
        name="confirm"
        autoComplete="off"
        autoCapitalize="characters"
        value={word}
        onChange={(e) => setWord(e.target.value)}
        className="h-[52px] rounded-2xl border border-line bg-chip px-4 text-[15px] outline-none focus:border-danger/60"
      />
      <button
        disabled={!ready || pending}
        className="h-[54px] rounded-full bg-danger text-[15px] font-bold text-white disabled:opacity-40"
      >
        {pending ? "Borrando…" : "Borrar mi cuenta"}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/** «Entrar a la demo»: inicia sesión con la cuenta pública y lleva al panel. */
export function DemoButton({ className }: { className: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signInDemo, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <button disabled={pending} className={className}>
        {pending ? "Entrando…" : "Entrar a la demo"}
      </button>
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
