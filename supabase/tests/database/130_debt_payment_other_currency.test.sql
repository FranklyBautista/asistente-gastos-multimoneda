-- Pagar una deuda con otra moneda (migración 20261130120000): el pago descuenta en la moneda
-- de la deuda, guarda lo que se entregó y su movimiento tiene que cuadrar con lo entregado.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
-- Desde 20261204120000 todo movimiento lleva concepto. Los de prueba que no lo necesitan
-- toman este por defecto (se revierte con la prueba).
alter table transactions alter column description set default 'movimiento de prueba';

insert into users (id, telegram_id, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', 13001, 'Ana'),
  ('00000000-0000-0000-0000-0000000000b2', 13002, 'Beto');

-- Ana le debe 100 USD a Miguel.
insert into debts (id, user_id, direction, counterparty, currency, amount, usd_per_unit,
                   rate_source, amount_usd) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'i_owe',
   'Miguel', 'USD', 100, 1, 'pivot', 100);

-- Gastos de 20 USDT de Ana (el bueno y uno de sobra) y uno de 20 USDT de Beto.
insert into transactions (id, user_id, account_id, currency, kind, amount, usd_per_unit,
                          rate_source, amount_usd)
select v.id::uuid, u.id, a.id, 'USDT', 'expense', 20, 0.999, 'coingecko', 19.98
from users u
join accounts a on a.user_id = u.id and a.currency = 'USDT'
join (values (13001, '11111111-0000-0000-0000-000000000001'),
             (13001, '11111111-0000-0000-0000-000000000002'),
             (13002, '11111111-0000-0000-0000-000000000003')) as v (tg, id)
  on v.tg = u.telegram_id;

-- ---- Lo que se entregó ----
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 20, 'USDT')$$,
  '23514', null, 'moneda entregada sin monto se rechaza'
);
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency, paid_amount)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 20, 'USD', 20)$$,
  '23514', null, 'la misma moneda de la deuda se guarda como null, no repetida'
);

-- ---- El movimiento cuadra con lo entregado ----
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, transaction_id)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 20, '11111111-0000-0000-0000-000000000001')$$,
  'P0001', 'payment_movement_mismatch',
  'un gasto en USDT no paga 20 USD si no se dice que se entregó en USDT'
);
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency, paid_amount,
                               transaction_id)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 20, 'USDT', 25, '11111111-0000-0000-0000-000000000001')$$,
  'P0001', 'payment_movement_mismatch', 'el monto entregado tiene que ser el del gasto'
);
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency, paid_amount,
                               transaction_id)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 20, 'USDT', 20, '11111111-0000-0000-0000-000000000003')$$,
  'P0001', 'payment_movement_mismatch', 'el gasto de otro usuario no paga la deuda'
);

-- ---- 20 USDT equivalentes a 20 USD ----
insert into debt_payments (id, user_id, debt_id, currency, amount, paid_currency, paid_amount,
                           transaction_id) values
  ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
   'd0000000-0000-0000-0000-000000000001', 'USD', 20, 'USDT', 20,
   '11111111-0000-0000-0000-000000000001');

select results_eq(
  $$select status, remaining from debt_balances
    where debt_id = 'd0000000-0000-0000-0000-000000000001'$$,
  $$values ('partial'::text, 80::numeric)$$,
  'la deuda baja de 100 a 80 USD'
);
select results_eq(
  $$select currency, remaining from debt_pending_totals
    where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  $$values ('USD'::text, 80::numeric)$$,
  'los totales siguen en la moneda de la deuda'
);
-- Lo pendiente se mide en la moneda de la deuda, no en lo entregado.
select throws_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency, paid_amount)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 81, 'VES', 1000)$$,
  'P0001', 'payment_exceeds_remaining', 'el equivalente no supera lo pendiente'
);
select lives_ok(
  $$insert into debt_payments (user_id, debt_id, currency, amount, paid_currency, paid_amount)
    values ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000001',
            'USD', 80, 'VES', 1000000)$$,
  'sin movimiento, se puede liquidar con otra moneda'
);

select * from finish();
rollback;
