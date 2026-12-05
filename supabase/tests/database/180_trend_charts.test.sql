-- Gráficas de la Fase 16 (migración 20261204140000_trend_charts): totales por día y gasto por
-- mes y categoría sobre un rango, en los días locales del usuario.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'beto@example.com');
-- Ana vive en Caracas (UTC−4); Beto, en Bogotá (UTC−5).
insert into users (id, telegram_id, display_name, auth_user_id, timezone) values
  ('00000000-0000-0000-0000-0000000000a1', 17001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001',
   'America/Caracas'),
  ('00000000-0000-0000-0000-0000000000b2', 17002, 'Beto', 'bbbbbbbb-0000-0000-0000-000000000002',
   'America/Bogota');

-- Movimientos en USD (amount_usd = amount). Las horas van en UTC.
insert into transactions (user_id, account_id, currency, kind, amount, usd_per_unit, rate_source,
                          amount_usd, category_id, description, occurred_at, deleted_at)
select u.id, a.id, 'USD', v.kind, v.amount, 1, 'pivot', v.amount,
       (select c.id from categories c where c.user_id is null and c.name = v.category
        and c.kind = v.kind),
       'movimiento de prueba', v.at::timestamptz, v.deleted_at::timestamptz
from (values
  -- Ana, octubre: 10 de comida el 31 y un ingreso de 100 el 15.
  (17001, 'expense', 10::numeric, 'comida', '2026-10-31 12:00+00', null),
  (17001, 'income', 100, 'salario', '2026-10-15 12:00+00', null),
  -- Ana, 1 de noviembre a las 02:30 UTC = 31 de octubre a las 22:30 en Caracas.
  (17001, 'expense', 5, 'transporte', '2026-11-01 02:30+00', null),
  -- Ana, noviembre: 20 y 7 de comida el 3, 30 de servicios el 20 y uno borrado de 999.
  (17001, 'expense', 20, 'comida', '2026-11-03 15:00+00', null),
  (17001, 'expense', 7, 'comida', '2026-11-03 18:00+00', null),
  (17001, 'expense', 30, 'servicios', '2026-11-20 15:00+00', null),
  (17001, 'expense', 999, 'comida', '2026-11-04 15:00+00', '2026-11-05 00:00+00'),
  -- Ana, sin categoría el 2 de diciembre.
  (17001, 'expense', 4, null, '2026-12-02 15:00+00', null),
  -- Beto, el mismo 3 de noviembre: Ana no debe verlo.
  (17002, 'expense', 500, 'comida', '2026-11-03 15:00+00', null)
) as v (telegram_id, kind, amount, category, at, deleted_at)
join users u on u.telegram_id = v.telegram_id
join accounts a on a.user_id = u.id and a.currency = 'USD';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- 1. daily_totals: un día por fila, con ceros en los huecos.
select is(
  (select count(*)::int from daily_totals('2026-10-30', '2026-11-05')), 7,
  'una fila por cada día del rango, incluidos los dos bordes'
);
select is(
  (select (income_usd, expenses_usd, expenses_count)::text
   from daily_totals('2026-10-30', '2026-11-05') where day = '2026-11-02'),
  '(0,0,0)', 'un día sin movimientos sale en cero'
);
select is(
  (select (expenses_usd, expenses_count)::text
   from daily_totals('2026-10-30', '2026-11-05') where day = '2026-10-31'),
  '(15.000000,2)', 'el gasto de las 22:30 en Caracas cae el 31 de octubre, no el 1 de noviembre'
);
select is(
  (select (expenses_usd, expenses_count)::text
   from daily_totals('2026-10-30', '2026-11-05') where day = '2026-11-03'),
  '(27.000000,2)', 'suma los gastos del día de Ana, sin el de Beto'
);
select is(
  (select expenses_usd from daily_totals('2026-11-04', '2026-11-04')), 0::numeric,
  'el gasto borrado no cuenta'
);
select is(
  (select sum(income_usd) from daily_totals('2026-10-01', '2026-10-31')), 100::numeric,
  'los ingresos van en su propia columna'
);
select is(
  (select count(*)::int from daily_totals('2026-11-03', '2026-11-03')), 1,
  'un rango de un solo día devuelve una fila'
);

-- 2. spending_by_month_category: meses locales y bordes del rango.
select is(
  (select array_agg((month, category, total_usd)::text order by month, total_usd desc)
   from spending_by_month_category('2026-10-01', '2026-12-31')),
  array[
    '(2026-10-01,comida,10.000000)', '(2026-10-01,transporte,5.000000)',
    '(2026-11-01,servicios,30.000000)', '(2026-11-01,comida,27.000000)',
    '(2026-12-01,"sin categoría",4.000000)'
  ],
  'gasto por mes local y categoría, sin ingresos, borrados ni lo de Beto'
);
select is(
  (select array_agg((month, category, total_usd)::text order by total_usd desc)
   from spending_by_month_category('2026-11-10', '2026-11-30')),
  array['(2026-11-01,servicios,30.000000)'],
  'un mes cortado por el rango solo suma lo que cae dentro'
);

-- 3. Rangos inválidos.
select throws_ok(
  $$select * from daily_totals('2026-11-05', '2026-11-01')$$, '22023', 'invalid_range',
  'daily_totals rechaza un rango invertido'
);
select throws_ok(
  $$select * from daily_totals('2024-12-01', '2026-12-31')$$, '22023', 'invalid_range',
  'daily_totals rechaza más de 731 días'
);
select is(
  (select count(*)::int from daily_totals('2025-01-01', '2027-01-01')), 731,
  'acepta justo 731 días (24 meses)'
);
select throws_ok(
  $$select * from spending_by_month_category('2026-11-05', null)$$, '22023', 'invalid_range',
  'spending_by_month_category rechaza un rango incompleto'
);

-- 4. Beto ve lo suyo, en sus días de Bogotá.
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(
  (select sum(expenses_usd) from daily_totals('2026-10-01', '2026-12-31')), 500::numeric,
  'Beto solo suma su gasto'
);

-- 5. Sin sesión no se ejecuta.
reset role;
set local role anon;
select throws_ok(
  $$select * from daily_totals('2026-11-01', '2026-11-30')$$, '42501', null,
  'anon no puede ejecutar daily_totals'
);
select throws_ok(
  $$select * from spending_by_month_category('2026-11-01', '2026-11-30')$$, '42501', null,
  'anon no puede ejecutar spending_by_month_category'
);

select * from finish();
rollback;
