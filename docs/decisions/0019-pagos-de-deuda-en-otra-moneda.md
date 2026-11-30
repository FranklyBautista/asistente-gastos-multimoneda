# 0019. Pagar deudas con otra moneda

- **Estado:** aceptada
- **Fecha:** 2026-11-30
- **Completa:** [0016. Seguimiento de deudas](0016-deudas.md)

## Contexto

La ADR 0016 dejó fuera de la v1 pagar una deuda en una moneda distinta a la suya: para pagar 20 USD con Bs había que anotar antes un cambio de moneda. En la práctica es lo normal: una deuda de 100 USD se abona con USDT, Bs o COP, según lo que uno tenga a mano y lo que acuerde con la otra persona. Lo que se quiere es escribir «abonados 20 USDT a la deuda de Miguel equivalente a 20 USD» y que la deuda baje de 100 a 80.

## Decisión

### 1. El pago guarda las dos caras

- `debt_payments.amount` y `currency` siguen siendo **lo que baja la deuda, en su moneda**. Por eso la FK compuesta, el trigger `debt_payments_check` (no pagar de más), `debt_balances` y `debt_pending_totals` no cambian, ni la web ni la app.
- Columnas nuevas `paid_currency` y `paid_amount` (migración `20261130120000_debt_payment_other_currency`): lo que se entregó de verdad, solo cuando fue en otra moneda. `null` = en la moneda de la deuda; la base exige que vayan juntas y que `paid_currency` no repita la de la deuda, para que haya una sola forma de decir «la misma moneda».
- El gasto o ingreso que nace del pago sale de una cuenta de la moneda entregada, por el monto entregado y con el snapshot de esa moneda (ADR 0002). Así el saldo de USDT baja 20 y el de USD no se toca.
- Trigger nuevo `debt_payments_movement_check` (solo al insertar): el movimiento enlazado tiene que ser del mismo dueño y de exactamente la moneda y el monto entregados. Antes la coincidencia era implícita; con dos monedas en juego, la garantiza la base. Va solo en `insert` para que el `on delete set null` de `transaction_id` no lo dispare.

### 2. La equivalencia la dice el usuario

- Lo acordado con la otra persona no tiene por qué ser la tasa del bot (sobre todo con el Bs), así que el bot **no convierte por su cuenta**. `ParsedDebtPayment` suma `debt_amount` y `debt_currency` (prompt `extraccion-v8`); el LLM solo los llena si el mensaje los dice.
- Si falta la equivalencia, el bot pregunta y sugiere la cuenta a la tasa de hoy como referencia: «La deuda con Miguel está en USD (pendiente 100,00 USD). ¿A cuánto equivalen los 20,00 USDT? A la tasa de hoy serían unos 19,98 USD.» La respuesta se junta con el mensaje anterior, como toda pregunta del bot (ADR 0006). Si no dice cuánto entregó («le pagué todo en USDT»), pregunta las dos cosas.
- Se descartó convertir automáticamente con la tasa del usuario: un abono de 20 USDT quedaría en 19,98 USD y una liquidación completa con USDT nunca llegaría a cero sin redondeos arbitrarios.

### 3. Qué deuda se está pagando

- Con equivalencia («equivalente a 20 USD»), se buscan las deudas de esa persona en esa moneda.
- Sin ella, primero las de la moneda del pago (si Miguel tiene una deuda en USDT, «le pagué 20 USDT» la paga como antes). Si no tiene ninguna en esa moneda, valen todas las suyas: es un pago con otra moneda. El resultado nunca mezcla las dos clases, así que la decisión de preguntar la equivalencia es una sola.
- Con deudas en varias monedas y sin equivalencia, la pregunta lista lo pendiente de cada una («100,00 USD y 5.000,00 Bs») y la respuesta («20 dólares») elige la deuda.

## Consecuencias

- Pruebas: 10 unitarias en `test_debts.py`, 2 de integración en `test_debt_repository.py`, pgTAP `130_debt_payment_other_currency` (9 casos) y 4 frases `pag-10` a `pag-13` en el set de evaluación. La prueba `070_debts` cambió un caso que enlazaba un pago en COP a un gasto en USD, que el trigger nuevo ahora rechaza.
- El `amount_usd` del gasto refleja la tasa de la moneda entregada, no la equivalencia acordada: es lo que vale lo que salió de la cuenta, igual que cualquier otro gasto.
- La diferencia entre la equivalencia acordada y la tasa del día no se registra como ganancia o pérdida cambiaria; se puede calcular después con `paid_amount` y los snapshots si hiciera falta.
- La migración se aplica en la nube antes de desplegar el bot: el bot nuevo inserta en `paid_currency` y `paid_amount`.
