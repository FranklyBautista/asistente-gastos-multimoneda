-- Registro manual (migración 20261201120000): create_transaction anota gastos e ingresos desde
-- la app con las mismas reglas y la misma tasa que el bot, y current_rate no se expone.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'beto@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'carla@example.com');
-- Ana prefiere la BCV; Beto tiene cuenta web sin vincular; Carla es otra usuaria del bot.
insert into users (id, telegram_id, display_name, auth_user_id, ves_rate_source) values
  ('00000000-0000-0000-0000-0000000000a1', 14001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001',
   'bcv'),
  ('00000000-0000-0000-0000-0000000000c3', 14003, 'Carla', 'aaaaaaaa-0000-0000-0000-000000000003',
   'parallel');

-- Solo las tasas de la prueba: la base local puede traer las que dejó el bot (se revierte).
delete from exchange_rates;

-- La BCV lleva 10 horas sin datos y la paralela es de hace 1 hora: los Bs salen con la
-- paralela, avisando que reemplazó a la BCV. El COP solo tiene una tasa vieja y el USDT
-- ninguna.
insert into exchange_rates (currency, source, usd_per_unit, fetched_at) values
  ('VES', 'bcv', 0.0016, now() - interval '10 hours'),
  ('VES', 'parallel', 0.0010, now() - interval '1 hour'),
  ('COP', 'fx', 0.00025, now() - interval '8 hours');

-- Ids que las pruebas usan con el rol de la app (la RLS esconde la cuenta de Carla).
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
  (select id from categories where user_id is null and name = 'salario') as salario,
  (select id from categories where user_id is null and name = 'pago de deudas') as pago_deudas;
grant select on ids to authenticated, anon;

-- La regla de la tasa es la misma que la de los saldos (y la del bot).
select results_eq(
  $$select usd_per_unit, rate_source, rate_replaced
    from current_rate('00000000-0000-0000-0000-0000000000a1', 'VES')$$,
  $$select usd_per_unit, rate_source, rate_replaced from account_balances_usd
    where account_id = (select ana_ves from ids)$$,
  'current_rate y account_balances_usd eligen la misma tasa del Bs'
);
select results_eq(
  $$select usd_per_unit, rate_source, fetched_at
    from current_rate('00000000-0000-0000-0000-0000000000a1', 'USD')$$,
  $$values (1::numeric, 'pivot'::text, null::timestamptz)$$,
  'USD es el pivote y no tiene fecha'
);
select is_empty(
  $$select * from current_rate('00000000-0000-0000-0000-0000000000a1', 'USDT')$$,
  'sin tasa guardada no hay fila'
);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$select * from current_rate('00000000-0000-0000-0000-0000000000a1', 'VES')$$,
  '42501', null, 'la app no puede llamar a current_rate'
);

-- Un gasto en Bs: tasa paralela, que reemplazó a la BCV vieja.
select results_eq(
  $$select amount_usd, rate_source, rate_stale, rate_replaced
    from create_transaction('expense', 1000, (select ana_ves from ids),
                            (select comida from ids), '  almuerzo   en   la U ')$$,
  $$values (1.000000::numeric, 'parallel'::text, false, 'bcv'::text)$$,
  'un gasto en Bs devuelve su equivalente y la tasa que usó'
);
select results_eq(
  $$select kind, amount, currency, description, raw_text, usd_per_unit, amount_usd,
           occurred_at > now() - interval '1 minute'
    from transactions where description like 'almuerzo%'$$,
  $$values ('expense'::text, 1000.000000::numeric, 'VES'::text, 'almuerzo en la U'::text,
            null::text, 0.0010000000::numeric, 1.000000::numeric, true)$$,
  'queda guardado con el concepto limpio, sin raw_text y con fecha de ahora'
);

-- Un ingreso con fecha pasada: guarda esa fecha, pero con la tasa de ahora (como el bot).
select lives_ok(
  $$select create_transaction('income', 250.5, (select ana_usd from ids),
                              (select salario from ids), 'quincena', now() - interval '3 days')$$,
  'acepta un ingreso con fecha pasada'
);
select results_eq(
  $$select rate_source, usd_per_unit, amount_usd,
           occurred_at < now() - interval '2 days'
    from transactions where description = 'quincena'$$,
  $$values ('pivot'::text, 1::numeric, 250.500000::numeric, true)$$,
  'el ingreso en USD va sin tasa y con la fecha que se dio'
);

-- Con una tasa vieja se anota igual, pero avisa.
select results_eq(
  $$select rate_stale, rate_fetched_at < now() - interval '6 hours'
    from create_transaction('expense', 20000, (select ana_cop from ids),
                            (select comida from ids), 'arepas')$$,
  $$values (true, true)$$,
  'con la tasa del COP de hace 8 horas avisa que está vieja'
);

-- Las mismas validaciones que el bot.
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), 'Gasto')$$,
  '22023', 'missing_concept', 'un concepto genérico no cuenta'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), '   ')$$,
  '22023', 'missing_concept', 'sin concepto no se guarda'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), null)$$,
  '22023', 'missing_concept', 'un concepto nulo tampoco'
);
select throws_ok(
  $$select create_transaction('expense', 0, (select ana_usd from ids),
                              (select comida from ids), 'pan')$$,
  '22023', 'invalid_amount', 'el monto debe ser mayor que cero'
);
select throws_ok(
  $$select create_transaction('expense', 1e14, (select ana_usd from ids),
                              (select comida from ids), 'pan')$$,
  '22023', 'invalid_amount', 'y menor que 1e14'
);
select throws_ok(
  $$select create_transaction('transfer', 10, (select ana_usd from ids),
                              (select comida from ids), 'pan')$$,
  '22023', 'invalid_kind', 'solo gastos e ingresos'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select salario from ids), 'pan')$$,
  '22023', 'category_mismatch', 'la categoría debe ser del mismo tipo'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select pago_deudas from ids), 'a Miguel')$$,
  '22023', 'debt_category', 'pagar una deuda va por su pago, no como gasto suelto'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select carla_usd from ids),
                              (select comida from ids), 'pan')$$,
  'P0002', 'account_not_found', 'no se anota en la cuenta de otra persona'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usdt from ids),
                              (select comida from ids), 'pan')$$,
  'P0002', 'rate_unavailable', 'sin ninguna tasa del USDT no hay snapshot'
);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), 'pan', now() + interval '1 day')$$,
  '22023', 'invalid_date', 'no se anota en el futuro'
);

-- Una cuenta web sin vincular no tiene usuario del bot.
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), 'pan')$$,
  '28000', 'not_linked', 'sin vínculo no se anota nada'
);

set local role anon;
select throws_ok(
  $$select create_transaction('expense', 10, (select ana_usd from ids),
                              (select comida from ids), 'pan')$$,
  '42501', null, 'anon no puede llamar a create_transaction'
);

reset role;
select is(
  (select count(*)::int from transactions
   where user_id = '00000000-0000-0000-0000-0000000000a1'),
  3, 'Ana tiene solo los tres movimientos válidos'
);
select is(
  (select count(*)::int from transactions
   where user_id = '00000000-0000-0000-0000-0000000000c3'),
  0, 'la cuenta de Carla queda intacta'
);

select * from finish();
rollback;
