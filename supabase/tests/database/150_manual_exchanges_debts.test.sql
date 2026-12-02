-- Registro manual, segunda parte (migración 20261201130000): cambios, deudas, pagos y borrar
-- desde la app, con las mismas reglas que el bot.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'beto@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'carla@example.com');
-- Beto tiene cuenta web sin vincular.
insert into users (id, telegram_id, display_name, auth_user_id, ves_rate_source) values
  ('00000000-0000-0000-0000-0000000000a1', 15001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001',
   'parallel'),
  ('00000000-0000-0000-0000-0000000000c3', 15003, 'Carla', 'aaaaaaaa-0000-0000-0000-000000000003',
   'parallel');

-- Solo las tasas de la prueba (la base local puede traer otras; se revierte). Todas frescas.
delete from exchange_rates;
insert into exchange_rates (currency, source, usd_per_unit, fetched_at) values
  ('VES', 'parallel', 0.001, now() - interval '1 hour'),
  ('COP', 'fx', 0.00025, now() - interval '1 hour'),
  ('USDT', 'coingecko', 1, now() - interval '1 hour');

-- Una deuda de Carla, que Ana no debe poder pagar ni borrar.
insert into debts (id, user_id, direction, counterparty, currency, amount, usd_per_unit,
                   rate_source, amount_usd) values
  ('d0000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', 'i_owe',
   'Pedro', 'USD', 10, 1, 'pivot', 10);

create temp table ids as
select
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and currency = 'VES') as ana_ves,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and currency = 'COP') as ana_cop,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and currency = 'USD') as ana_usd,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and currency = 'USDT') as ana_usdt,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000c3'
     and currency = 'USD') as carla_usd,
  (select id from categories where user_id is null and name = 'comida') as comida,
  (select id from categories where user_id is null and name = 'salario') as salario;
grant select on ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- ---- Cambios ----
select results_eq(
  $$select effective_rate, reference_rate, difference_pct, rate_stale
    from create_exchange((select ana_usdt from ids), (select ana_ves from ids), 100, 105000)$$,
  $$values (1050.0000000000::numeric, 1000.0000000000::numeric, 5.00::numeric, false)$$,
  '100 USDT por 105.000 Bs: 5 % por encima de la referencia'
);
select results_eq(
  $$select from_amount, to_amount, effective_rate, reference_rate, raw_text
    from exchanges where from_amount = 100$$,
  $$values (100.000000::numeric, 105000.000000::numeric, 1050.0000000000::numeric,
            1000.0000000000::numeric, null::text)$$,
  'el cambio queda guardado con sus dos tasas'
);
select results_eq(
  $$select reference_rate, difference_pct
    from create_exchange((select ana_usd from ids), (select ana_cop from ids), 10, 39000)$$,
  $$values (4000.0000000000::numeric, -2.50::numeric)$$,
  'de USD a COP la referencia sale de la tasa del COP'
);
select throws_ok(
  $$select create_exchange((select ana_usd from ids), (select ana_usd from ids), 10, 10)$$,
  '22023', 'same_currency', 'entre la misma moneda no hay cambio'
);
select throws_ok(
  $$select create_exchange((select ana_usd from ids), (select ana_ves from ids), 10, 0)$$,
  '22023', 'invalid_amount', 'los dos montos deben ser mayores que cero'
);
select throws_ok(
  $$select create_exchange((select carla_usd from ids), (select ana_ves from ids), 10, 10000)$$,
  'P0002', 'account_not_found', 'no se cambia desde la cuenta de otra persona'
);

-- ---- Deudas ----
select results_eq(
  $$select amount_usd, rate_source, rate_stale
    from create_debt('i_owe', '  Miguel  ', 'USD', 20, 'el almuerzo')$$,
  $$values (20.000000::numeric, 'pivot'::text, false)$$,
  'le debo 20 USD a Miguel'
);
select results_eq(
  $$select direction, counterparty, counterparty_key, currency, amount, description, raw_text
    from debts where counterparty = 'Miguel'$$,
  $$values ('i_owe'::text, 'Miguel'::text, 'miguel'::text, 'USD'::text, 20.000000::numeric,
            'el almuerzo'::text, null::text)$$,
  'la deuda queda con la persona limpia y su concepto'
);
select results_eq(
  $$select amount_usd from create_debt('owed_to_me', 'Luisa', 'COP', 40000)$$,
  $$values (10.000000::numeric)$$,
  'Luisa me debe 40.000 COP, sin concepto (es opcional)'
);
select throws_ok(
  $$select create_debt('i_owe', '   ', 'USD', 5)$$,
  '22023', 'invalid_counterparty', 'hace falta a quién'
);
select throws_ok(
  $$select create_debt('lend', 'Miguel', 'USD', 5)$$,
  '22023', 'invalid_direction', 'solo «le debo» o «me debe»'
);
select throws_ok(
  $$select create_debt('i_owe', 'Miguel', 'EUR', 5)$$,
  '22023', 'invalid_currency', 'solo las cuatro monedas'
);
select throws_ok(
  $$select create_debt('i_owe', 'Miguel', 'USD', 5, null, (select salario from ids))$$,
  '22023', 'category_mismatch', 'la categoría de una deuda es de gasto'
);

-- ---- Pagos ----
select results_eq(
  $$select remaining, status, transaction_id is not null
    from pay_debt((select id from debts where counterparty = 'Miguel'), 5,
                  (select ana_usd from ids))$$,
  $$values (15.000000::numeric, 'partial'::text, true)$$,
  'abono 5 USD desde efectivo USD: quedan 15'
);
select results_eq(
  $$select t.kind, t.amount, t.currency, t.description, c.name
    from transactions t join categories c on c.id = t.category_id
    where t.description = 'deuda con Miguel' and t.currency = 'USD'$$,
  $$values ('expense'::text, 5.000000::numeric, 'USD'::text, 'deuda con Miguel'::text,
            'pago de deudas'::text)$$,
  'el abono sale como gasto en «pago de deudas»'
);
select results_eq(
  $$select remaining from pay_debt((select id from debts where counterparty = 'Miguel'), 10,
                                   (select ana_ves from ids), 10000)$$,
  $$values (5.000000::numeric)$$,
  'pago 10.000 Bs equivalentes a 10 USD: quedan 5'
);
select results_eq(
  $$select p.currency, p.amount, p.paid_currency, p.paid_amount, t.currency, t.amount
    from debt_payments p join transactions t on t.id = p.transaction_id
    where p.paid_currency = 'VES'$$,
  $$values ('USD'::text, 10.000000::numeric, 'VES'::text, 10000.000000::numeric,
            'VES'::text, 10000.000000::numeric)$$,
  'el pago guarda lo entregado en Bs y el movimiento mueve esos Bs'
);
select throws_ok(
  $$select pay_debt((select id from debts where counterparty = 'Miguel'), 6,
                    (select ana_usd from ids))$$,
  'P0001', 'payment_exceeds_remaining', 'no se paga más de lo pendiente'
);
select throws_ok(
  $$select pay_debt((select id from debts where counterparty = 'Luisa'), null,
                    (select ana_usd from ids))$$,
  '22023', 'invalid_paid_amount', 'desde otra moneda hace falta cuánto se entregó'
);
select throws_ok(
  $$select pay_debt((select id from debts where counterparty = 'Luisa'), null, null, 100)$$,
  '22023', 'invalid_paid_amount', 'sin cuenta, el pago es en la moneda de la deuda'
);
select results_eq(
  $$select remaining, status, transaction_id
    from pay_debt((select id from debts where counterparty = 'Miguel'))$$,
  $$values (0.000000::numeric, 'settled'::text, null::uuid)$$,
  'el resto, sin cuenta: queda liquidada y sin movimiento'
);
select throws_ok(
  $$select pay_debt((select id from debts where counterparty = 'Miguel'))$$,
  '22023', 'debt_settled', 'una deuda liquidada no se vuelve a pagar'
);
select throws_ok(
  $$select pay_debt('d0000000-0000-0000-0000-0000000000c3', 1)$$,
  'P0002', 'debt_not_found', 'no se paga la deuda de otra persona'
);

-- ---- Borrar ----
select is(
  delete_entry('debt_payment', (select id from debt_payments where paid_currency = 'VES')),
  1, 'borrar el pago en Bs'
);
select results_eq(
  $$select (select remaining from debt_balances where counterparty = 'Miguel'),
           (select deleted_at is not null from transactions
            where currency = 'VES' and description = 'deuda con Miguel')$$,
  $$values (10.000000::numeric, true)$$,
  'la deuda vuelve a tener 10 pendientes y el movimiento en Bs se borró con el pago'
);
select is(
  delete_entry('debt_payment', (select id from debt_payments where paid_currency = 'VES')),
  0, 'borrarlo otra vez no hace nada'
);
select throws_ok(
  $$select delete_entry('transaction', (select id from transactions
                         where currency = 'USD' and description = 'deuda con Miguel'))$$,
  '22023', 'debt_linked', 'el movimiento de un pago se borra borrando el pago'
);
select throws_ok(
  $$select delete_entry('debt', (select id from debts where counterparty = 'Miguel'))$$,
  '22023', 'debt_has_payments', 'una deuda con pagos no se anula'
);
select is(
  delete_entry('debt', (select id from debts where counterparty = 'Luisa')),
  1, 'una deuda sin pagos sí se anula'
);
select is(
  delete_entry('exchange', (select id from exchanges where from_amount = 100)),
  1, 'borrar un cambio'
);
select throws_ok(
  $$select delete_entry('debt', 'd0000000-0000-0000-0000-0000000000c3')$$,
  'P0002', 'entry_not_found', 'no se borra lo de otra persona'
);
select throws_ok(
  $$select delete_entry('budget', gen_random_uuid())$$,
  '22023', 'invalid_entry', 'solo movimientos, cambios, deudas y pagos'
);

-- Sin vínculo no se anota nada, y anon no puede llamar a nada.
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select create_debt('i_owe', 'Miguel', 'USD', 5)$$,
  '28000', 'not_linked', 'sin vínculo no se anotan deudas'
);
set local role anon;
select throws_ok(
  $$select pay_debt('d0000000-0000-0000-0000-0000000000c3', 1)$$,
  '42501', null, 'anon no puede pagar deudas'
);

select * from finish();
rollback;
