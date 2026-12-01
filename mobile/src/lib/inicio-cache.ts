import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  type DehydrateOptions,
  hydrate,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { type Persister, persistQueryClientSave } from "@tanstack/react-query-persist-client";

import { chunkedStorage, type KeyValueStore } from "./secure-storage";

/**
 * Inicio sin conexión: lo último que mostró Inicio se guarda en el llavero del teléfono
 * (Keystore en Android, Keychain en iOS) con `chunkedStorage`, igual que la sesión, así que
 * queda cifrado por el sistema y nunca en texto plano. Solo se guarda Inicio (usuario vinculado,
 * saldos, mes en curso, topes y ritmo de gasto); Movimientos, Gráficas, Cambios y Deudas siguen
 * solo en memoria.
 */

/** Clave en el llavero; `chunkedStorage` la parte en `inicio-cache.n`, `inicio-cache.0`… */
export const CACHE_KEY = "inicio-cache";
/** Versión del formato: subirla descarta lo guardado con un formato anterior. */
export const CACHE_VERSION = "1";
/** Lo guardado sirve una semana; después se borra sin mostrarlo. */
export const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** Las consultas de Inicio (ver app/(panel)/index.tsx y useLinkedUser). */
export const INICIO_QUERIES = ["linked-user", "balances", "month", "budgets", "pace"];
/** Las que llevan el día local de segundo elemento: `["month", "2026-12-01"]`. */
const DAILY_QUERIES = ["month", "budgets", "pace"];

export function isInicioQuery(key: QueryKey): boolean {
  return INICIO_QUERIES.includes(String(key[0]));
}

function isDaily(key: QueryKey): boolean {
  return DAILY_QUERIES.includes(String(key[0]));
}

/**
 * Las consultas de Inicio viven en memoria tanto como lo guardado: si el recolector las sacara
 * antes, la siguiente escritura las borraría del llavero.
 */
export function keepInicioQueries(queryClient: QueryClient): void {
  for (const key of INICIO_QUERIES) queryClient.setQueryDefaults([key], { gcTime: MAX_AGE });
}

/**
 * Qué se guarda: solo consultas de Inicio que terminaron bien y, de las diarias, solo las del día
 * más reciente (las de días anteriores ya no se muestran). Nunca mutaciones.
 */
export function inicioDehydrateOptions(queryClient: QueryClient): DehydrateOptions {
  const days = queryClient
    .getQueryCache()
    .getAll()
    .filter((q) => isDaily(q.queryKey))
    .map((q) => String(q.queryKey[1]));
  const latest = days.sort().at(-1);
  return {
    shouldDehydrateQuery: (query) =>
      query.state.status === "success" &&
      isInicioQuery(query.queryKey) &&
      (!isDaily(query.queryKey) || query.queryKey[1] === latest),
    shouldDehydrateMutation: () => false,
  };
}

/** Lo guardado es de una cuenta: con otra cuenta, o con otro formato, se descarta. */
export function busterFor(userId: string): string {
  return `${CACHE_VERSION}:${userId}`;
}

/**
 * El llavero de Inicio. `persister` da uno por sesión: deja de escribir apenas `isActive()` es
 * false, para que una escritura con retraso (van agrupadas cada `throttleTime`) no reviva los
 * datos de una sesión que ya se cerró. `clear` borra lo guardado.
 */
export function inicioCache(store: KeyValueStore, { throttleTime = 1000 } = {}) {
  const storage = chunkedStorage(store);
  // Una sola fila para el llavero: chunkedStorage escribe en varios pasos, y un borrado
  // intercalado con una escritura a medias dejaría trozos de la cuenta anterior.
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  return {
    persister(isActive: () => boolean): Persister {
      return createAsyncStoragePersister({
        key: CACHE_KEY,
        throttleTime,
        storage: {
          getItem: (key) => serial(() => storage.getItem(key)),
          setItem: (key, value) =>
            serial(async () => {
              if (isActive()) await storage.setItem(key, value);
            }),
          removeItem: (key) => serial(() => storage.removeItem(key)),
        },
      });
    },
    clear: () => serial(() => storage.removeItem(CACHE_KEY)),
  };
}

export type InicioSession = {
  queryClient: QueryClient;
  persister: Persister;
  userId: string;
  /** false en cuanto se cierra la sesión o cambia la cuenta. */
  isActive: () => boolean;
};

/**
 * Pone en la caché lo guardado de esta cuenta. Lo vencido, lo ilegible, lo de otra cuenta o de
 * otro formato se borra sin mostrarse; si la sesión terminó mientras se leía el llavero, no se
 * pinta nada.
 */
export async function restoreInicio(
  { queryClient, persister, userId, isActive }: InicioSession,
  now = Date.now(),
): Promise<void> {
  let saved;
  try {
    saved = await persister.restoreClient();
  } catch {
    await persister.removeClient();
    return;
  }
  if (!saved || !isActive()) return;
  if (saved.buster !== busterFor(userId) || !(now - saved.timestamp <= MAX_AGE)) {
    await persister.removeClient();
    return;
  }
  hydrate(queryClient, saved.clientState);
}

/**
 * Guarda Inicio cada vez que una de sus consultas trae datos nuevos o sale de la caché (no en cada
 * cambio de estado: cada escritura en el llavero cuesta). Devuelve cómo dejar de guardar.
 */
export function persistInicio({ queryClient, persister, userId }: InicioSession): () => void {
  function save() {
    persistQueryClientSave({
      queryClient,
      persister,
      buster: busterFor(userId),
      dehydrateOptions: inicioDehydrateOptions(queryClient),
    }).catch(() => undefined); // sin llavero, Inicio sigue funcionando en memoria
  }
  return queryClient.getQueryCache().subscribe((event) => {
    if (!isInicioQuery(event.query.queryKey)) return;
    if (event.type === "removed" || (event.type === "updated" && event.action.type === "success")) {
      save();
    }
  });
}

/** La antigüedad de datos traídos en `updatedAt`, para el aviso sin conexión: «hace 3 horas». */
export function formatAge(updatedAt: number, now = Date.now()): string {
  const minutes = Math.floor((now - updatedAt) / 60_000);
  if (minutes < 1) return "unos segundos";
  if (minutes < 60) return minutes === 1 ? "1 minuto" : `${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hora" : `${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 día" : `${days} días`;
}
