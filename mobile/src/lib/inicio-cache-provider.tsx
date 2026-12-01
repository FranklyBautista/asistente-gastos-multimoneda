import { IsRestoringProvider, useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { type ReactNode, useEffect, useState } from "react";

import { useAuth } from "./auth";
import { inicioCache, persistInicio, restoreInicio } from "./inicio-cache";

const cache = inicioCache(SecureStore);

/**
 * Inicio sin conexión (ver inicio-cache.ts). Con la sesión ya leída, restaura lo guardado de esa
 * cuenta y desde ahí guarda cada cambio de Inicio. Mientras restaura, las consultas esperan
 * (IsRestoringProvider): así no piden a la red lo que ya está guardado ni lo pisan. Sin sesión,
 * o al cambiar de cuenta, lo guardado se borra.
 *
 * El bloqueo con biometría arranca tapando la app y solo se quita tras leer la preferencia, así
 * que nada restaurado se ve antes de desbloquear.
 */
export function InicioCacheProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { session, loading } = useAuth();
  const userId = session?.user.id ?? null;
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!userId) {
      void cache.clear().catch(() => undefined);
      return;
    }
    let active = true;
    let stop = () => {};
    const isActive = () => active;
    const options = { queryClient, persister: cache.persister(isActive), userId, isActive };
    void restoreInicio(options)
      .catch(() => undefined)
      .then(() => {
        // Si la sesión se cerró mientras se leía el llavero, no se guarda ni se pinta nada.
        if (!active) return;
        stop = persistInicio(options);
        setRestoredFor(userId);
      });
    return () => {
      active = false;
      stop();
      setRestoredFor(null);
    };
  }, [loading, userId, queryClient]);

  const restoring = loading || (userId !== null && restoredFor !== userId);
  return <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>;
}
