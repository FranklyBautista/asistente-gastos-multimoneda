# 0021. Registro manual en la app y la web

- **Estado:** aceptada
- **Fecha:** 2026-12-02
- **Completa:** [0014. Panel web](0014-panel-web.md), [0018. App móvil](0018-app-movil.md), [0019. Pagos de deuda en otra moneda](0019-pagos-de-deuda-en-otra-moneda.md)

## Contexto

Hasta la Fase 13, todo se anotaba escribiéndole al bot de Telegram. La app y la web solo leían y corregían. Si el bot se cae (Railway, Gemini o Telegram), no hay forma de anotar un gasto. Y si se anota algo mal, la única salida es el Deshacer del bot, que solo sirve para lo último. Decidido el 2026-12-01: gastos, ingresos, cambios, deudas y pagos se pueden anotar a mano desde la app y la web, y se puede borrar lo anotado por error.

## Decisión

- **Se escribe por RPC, no por tablas.** Cada alta es una función `security definer` que valida al dueño con `app_user_id()` y calcula el snapshot en USD en la base. Son `create_transaction`, `create_exchange`, `create_debt`, `pay_debt` y `delete_entry` (migraciones `20261201120000_manual_entry` y `20261201130000_manual_exchanges_debts`). La app y la web siguen sin permiso de escritura sobre las tablas (ADR 0012 y 0018), como `edit_transaction`. Un cliente modificado no puede saltarse una regla, porque la regla está en Postgres.
- **Las mismas reglas que el bot:**
  - el concepto es obligatorio y no vale uno genérico (`GENERIC_CONCEPTS`, ADR 0020; `test_sql_parity.py` vigila que la lista sea la misma);
  - el monto es mayor que 0 y menor que 1e14;
  - «pago de deudas» y «cobro de deudas» quedan fuera de los gastos e ingresos sueltos: se anotan pagando la deuda;
  - el pago en otra moneda pide lo entregado (ADR 0019).
- **La misma tasa que el bot.** `current_rate` elige la fuente con la regla de `rates.for_user`: tu fuente del Bs si está fresca y, si no, otra fresca. La prueba pgTAP `140` comprueba que coincide con `account_balances_usd`. Un día pasado se anota con la hora actual y la tasa de ahora, como «ayer gasté 15» en el bot.
- **La tasa vieja se acepta, con aviso.** Con el bot caído también dejan de llegar las tasas. Bloquear el registro dejaría a la persona sin anotar justo cuando más lo necesita, así que se guarda con la última tasa. Antes de guardar, el formulario avisa: «La tasa de Bs (BCV) es de hace 9 horas». El umbral es el mismo de Inicio (6 h) y la fecha sale de `account_balances_usd`. USD es el pivote y no tiene aviso. Si una moneda no tiene ninguna tasa, la base responde `rate_unavailable`.
- **Borrar sigue las reglas del Deshacer del bot:**
  - movimientos y cambios: borrado lógico (`deleted_at`);
  - el movimiento de un pago de deuda no se borra suelto (`debt_linked`): se borra el pago, y su movimiento se va con él en la misma transacción;
  - una deuda solo se anula sin pagos vigentes (`debt_has_payments`).
- **Un solo traductor de errores.** `entry.ts` traduce los códigos de error, resuelve la fecha y arma el aviso de tasa vieja. Es copia exacta en `mobile/src/lib/` y `web/src/lib/`, vigilada por `parity-test.ts`, igual que `edit-errors.ts`.

## Interfaz

- **App:**
  - el botón «+» sobre las pestañas abre Gasto, Ingreso, Cambio o Deuda (`nuevo/[tipo]`);
  - tocar una deuda abre `pagar/[id]`: pagar o cobrar, sus pagos con «Borrar» y «Anular deuda» si no tiene pagos;
  - «Borrar movimiento» está en la edición, y tocar un cambio ofrece borrarlo.
- **Web:**
  - el «+» de la barra lleva a `/nuevo` (antes abría Telegram);
  - `/deudas/detalle?id=` tiene lo mismo que `pagar/[id]` en la app;
  - Cambios y la edición de movimientos tienen «Borrar», con confirmación del navegador.
  - Las Server Actions de `actions.ts` solo leen los campos y llaman al RPC.
  - Los formularios se envían desde `onSubmit`: con `<form action>`, React 19 vacía los campos al terminar, y la persona perdería lo escrito si la base rechaza el envío.
  - La ruta de la deuda usa `?id=` y no `[id]`: el menú lee `usePathname`, y con un parámetro desconocido no se podría prerenderizar (Cache Components).

## Consecuencias

- Hay una segunda forma de anotar, sin LLM y sin Telegram. El bot sigue siendo la forma rápida. Lo anotado a mano queda con `raw_text` vacío y no alimenta las correcciones del bot.
- Más superficie de escritura, toda dentro de cinco funciones con pruebas:
  - pgTAP `140` y `150`, con 58 casos (dueño, `anon` sin `execute`, montos, concepto, tasa, pagos de más, borrar con pagos);
  - Jest de formularios y errores en la app;
  - el recorrido de Maestro, que anota y borra un gasto, paga una deuda, borra el pago y la anula;
  - Playwright `registro.spec.ts` en la web.
- Las migraciones tienen que estar en la nube antes del merge. Si no, el «+» de producción falla con «función no encontrada».
