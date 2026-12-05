# 0020. Concepto obligatorio en gastos e ingresos

- **Estado:** aceptada
- **Fecha:** 2026-11-30
- **Completa:** [0005. Extracción con LLM](0005-extraccion-con-llm.md)

## Contexto

Hasta ahora, «gasté 15 dólares» o «me pagaron 200 usdt» se guardaban igual: el LLM rellenaba la descripción con palabras vacías («gasto», «pago recibido») y la categoría caía en «otros» u «otros ingresos». Esos movimientos no dicen en qué se fue el dinero ni de dónde vino, y estropean justo lo que el proyecto quiere responder: el gasto por categoría, el resumen semanal y los topes. Regla nueva: ningún gasto ni ingreso se guarda sin su concepto.

## Decisión

- **Concepto** = qué fue el gasto o de dónde vino el ingreso. Es la `description` del movimiento.
- `ParsedTransaction.description` pasa a ser opcional (prompt `extraccion-v8`). El prompt pide `null` cuando el mensaje no lo dice y prohíbe inventarlo o poner palabras vacías. Los dos ejemplos que enseñaban «gasto» y «pago recibido» ahora llevan `null`.
- `concept_or_none` (dominio) limpia el concepto y trata como faltantes las palabras genéricas de `GENERIC_CONCEPTS` («gasto», «pago», «ingreso», «compra», «dinero»…), por si el LLM las pone igual.
- Una categoría concreta cuenta como concepto: «gasté 15 en comida» se guarda con concepto «comida». La de respaldo («otros», «otros ingresos») no cuenta.
- Si falta, `TransactionService` pregunta **antes que la moneda**: «¿En qué gastaste los 15,00 USD?» o «¿De dónde vinieron los 200,00 USDT?». La respuesta se junta con el mensaje anterior, como toda pregunta del bot (ADR 0006). Después, si la moneda era dudosa, llegan sus botones como siempre. Con varios movimientos en un mensaje, pregunta solo por los que faltan, y no se guarda ninguno hasta tenerlos todos.
- `_save` se niega a guardar un borrador sin concepto (`ValueError`): si algún flujo nuevo se saltara la pregunta, falla en vez de guardar a medias.

## Alcance

- Aplica a lo que se anota escribiendo en el chat. Los movimientos que crea el bot ya llevan su concepto: el pago de una deuda («deuda con Miguel»). Los cambios de moneda no son gastos ni ingresos.
- ~~No se agregó un `check` en la base.~~ **Actualizado el 2026-12-04** (migración `20261204120000_concept_required`):
  - **Restricción en la tabla:** `transactions_description_present` exige que el concepto no sea nulo ni vacío. En la nube no había ninguno así (0 de 47), así que entró validada.
  - **Genéricos:** la restricción no frena «gasto» ni «ingreso». Eso lo hacen el bot, `create_transaction` y `edit_transaction`. Quedaron 16 movimientos viejos con concepto genérico (11 «ingreso» y 5 «gasto», de noviembre).
  - **Edición del concepto:** `edit_transaction` acepta `p_description` (opcional), y la app y la web lo muestran como campo «Concepto». Solo se manda si cambió, así que esos 16 se pueden seguir editando sin tocarlo, o corregir.
  - **Lo que no va a `corrections`:** un cambio de concepto cuenta como edición, pero no se guarda en esa tabla. Son ejemplos para el prompt del bot, que solo conoce categoría, moneda, monto, tipo y cuenta.

## Consecuencias

- Un mensaje más en los casos sin concepto. Es el costo buscado: menos «otros» en las gráficas y en el resumen.
- Evaluación: métrica nueva «concepto» (clave `has_concept` en el dataset, con la misma regla del bot) y 5 frases `con-01` a `con-05`.
- Pruebas: 5 del servicio en `test_transaction_service.py`, 7 casos del parser en `test_extraction.py` y 1 de la métrica en `test_evaluation.py`.
