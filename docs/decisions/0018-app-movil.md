# 0018. App móvil con Expo como otro cliente de Supabase

- **Estado:** aceptada (MVP; el resto de la Fase 13 sigue pendiente)
- **Fecha:** 2026-11-21

## Contexto

La web (ADR 0012 y 0014) se usa sobre todo desde el teléfono, y lo que más se consulta ahí son los saldos y el último movimiento. La Fase 13 lleva el panel a una app Android que se pueda instalar con un enlace, sin backend nuevo ni migraciones.

## Decisión

### 1. Expo (React Native) en `mobile/`, no una PWA

- **Por qué Expo y no una PWA:** una PWA reutilizaría la web, pero en Android no puede guardar la sesión en el Keystore. Además, la biometría al abrir queda limitada y la instalación depende del navegador. Expo da acceso nativo (`expo-secure-store` y, más adelante, `expo-local-authentication`) y un APK con EAS. Sirve también para un portafolio móvil.
- **Por qué no Flutter ni Kotlin:** el resto del proyecto es TypeScript. Con Expo, la app comparte el formato, los mensajes y los tipos de la base con la web.
- **Proyecto aparte:** con su propio `package.json`, su CI `mobile.yml` con filtro de rutas y sus tareas `mobile-*` en `tasks.ps1`. Así la web y el bot no dependen de React Native, ni sus CI se rompen por la app.

### 2. Mismo modelo de seguridad que la web

- Solo la llave publicable en `EXPO_PUBLIC_*`. Las lecturas pasan por la RLS de la sesión y las escrituras por funciones `security definer` (por ahora solo `redeem_link_code`).
- La sesión se guarda en el llavero (`expo-secure-store`), partida en trozos de 1.800 caracteres porque algunos iOS rechazan valores de más de 2 KB. El contador de trozos se escribe al final: una escritura a medias cuenta como sesión ausente.
- El token se refresca solo con la app en primer plano (`startAutoRefresh` y `stopAutoRefresh` según `AppState`).
- TanStack Query guarda los datos en memoria y los borra al cerrar sesión o al entrar con otra cuenta.
- **Inicio sin conexión:** solo lo de Inicio (usuario vinculado, saldos, mes en curso, topes y ritmo de gasto, y de lo diario solo el último día) se guarda además en el llavero, con el mismo `chunkedStorage` sobre `expo-secure-store` que la sesión (`mobile/src/lib/inicio-cache.ts`). Así queda cifrado por el Keystore o el Keychain sin criptografía propia. Movimientos, Gráficas, Cambios y Deudas siguen solo en memoria.
  - **Cuánto dura:** una semana desde la última vez que se guardó. Lo guardado lleva un `buster` con la versión del formato y el id de la cuenta: lo vencido, lo de otra cuenta o lo de otro formato se borra sin mostrarse.
  - **Cuándo se borra:** al cerrar sesión, al cambiar de cuenta y al abrir la app sin sesión. Las escrituras y el borrado pasan por una sola fila, y cada sesión deja de escribir en cuanto termina, así que una escritura con retraso no revive los datos. Si la sesión se cierra mientras se lee el llavero, lo leído no se pinta.
  - **Al abrir la app:** las consultas esperan a que termine la restauración y el bloqueo con biometría tapa la app desde el arranque, así que nada restaurado se ve antes de desbloquear.
  - **En pantalla:** si la red falla y hay datos guardados, Inicio los muestra con el aviso «Sin conexión · datos de hace X» en vez de la pantalla de error. No se usa NetInfo: basta con que la consulta falle teniendo datos (`isRefetchError`).
  - **Límite:** Inicio sin conexión necesita una sesión. Si la app se abre sin red con el token de acceso ya vencido (dura una hora), `getSession` de supabase-js no puede refrescarlo y devuelve `null`, así que la app manda al login aunque haya datos guardados. Resolverlo implica tocar cómo se restaura la sesión y queda pendiente.

### 3. Cero cálculos de dinero en el cliente

- **Origen de los datos:** saldos, equivalentes en USD, diferencias de cambio y pendientes de deudas vienen de `account_balances_usd`, `list_transactions`, `spending_by_category`, `exchange_history` y `debt_balances`.
- **Lo que suma la app:** como la web, solo suma lo ya convertido (el consolidado y el mes en curso) y promedia las diferencias de cambio.
- **Copias de la web:** `format.ts`, `link-errors.ts` y `database.types.ts` son copias exactas de `web/src/lib/`, vigiladas por `parity-test.ts`. Se eligieron copias y no un paquete compartido para no meter un workspace de npm en un repo que hoy tiene dos proyectos de Node independientes.

### 4. Alcance del MVP

- **Incluido:** login, registro y vinculación con el código de `/vincular`; pestañas Inicio, Movimientos (filtro por moneda y scroll infinito), Cambios y Deudas.
- **Navegación:** Expo Router con `Tabs` de JavaScript.
- **Estilos:** `StyleSheet` con los colores de `globals.css`.
- **Se pospone:**
  - Edición de movimientos.
  - Gráficas (Victory Native).
  - Topes y colchón.
  - Biometría.
  - NativeWind y la fuente Plus Jakarta Sans (la fuente se agregó después; ver la sección 5).
  - E2E con Maestro.
  - Build del APK.
- **Registro:** no se configuró un enlace profundo (`asistentegastos://`). El correo de confirmación abre la web y luego se entra en la app con correo y contraseña.

### 5. Diseño: fuente, ícono y texto dinámico (2026-12-01)

- **Estilos:** se sigue con `StyleSheet` y `src/theme.ts`; NativeWind no se adopta porque la paleta y las formas ya están centralizadas y migrar cada pantalla no cambiaría nada visible.
- **Fuente:** Plus Jakarta Sans, la de la web, con `@expo-google-fonts/plus-jakarta-sans`. `_layout.tsx` carga los pesos 400 a 800 bajo una sola familia (`useFonts` con `fontDefinitions`, SDK 58), así que `fontWeight` elige el archivo y los textos anidados heredan como siempre. El splash se queda hasta que carga; si falla, la app sigue con la fuente del sistema.
  - **Dónde se aplica:** `Text` y `TextInput` de `src/components/text.tsx` ponen la familia por defecto, y eslint prohíbe importarlos de `react-native`. Los encabezados y las pestañas la toman de `theme.fonts` de React Navigation, y los ejes de las gráficas cargan su propio `.ttf` en Skia (`useFont`), que no ve las fuentes de expo-font.
- **Ícono y splash:** el símbolo `currency_exchange` de Material Symbols Rounded (Google, Apache 2.0), en el blanco del acento sobre el carbón de la paleta. Ícono adaptativo con el símbolo al 42 % para que ninguna máscara lo corte, y versión monocroma para los íconos temáticos de Android 13+.
- **Texto dinámico:** el texto respeta el tamaño de letra del teléfono sin tope y se reacomoda. Hay dos excepciones, revisadas en el emulador con la letra al 200 %:
  - Lo que vive en una forma de tamaño fijo (el círculo del saldo en Inicio y las etiquetas de las pestañas) usa `fitInShape`: crece hasta un 40 % y, si no cabe, se encoge en una sola línea.
  - Las filas de dos columnas se adaptan: la de movimientos se apila desde el 130 % (`useLargeText`), y en Cambios y Deudas el dato de la derecha baja de línea con `flexWrap`.

## Consecuencias

- **Builds y CI:** la app corre en Expo Go mientras no haya librerías nativas fuera de él. El CI compila el bundle de Android con `expo export`, pero no prueba en un dispositivo.
- **Copias de la web:** si cambia una migración, hay que regenerar los tipos de la web y copiarlos a `mobile/`. El CI de la app corre también con cambios en `web/src/lib/`, así que lo avisa.
- **Variables al compilar:** las `EXPO_PUBLIC_*` se fijan al compilar, como las `NEXT_PUBLIC_*` de Vercel (ADR 0013). Un build de EAS necesita las variables cargadas en EAS antes de compilar.
