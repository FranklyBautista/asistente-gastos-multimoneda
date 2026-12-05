-- Mejoras de la auditoría del 2026-11-28 (migración 20261128120000): la tasa del Bs de los
-- saldos sigue el mismo respaldo que el bot, y los totales de deudas y cambios salen de la base.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
-- Desde 20261204120000 todo movimiento lleva concepto. Los de prueba que no lo necesitan
-- toman este por defecto (se revierte con la prueba).
alter table transactions alter column description set default 'movimiento de prueba';

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'beto@example.com');
-- Ana prefiere la BCV; Beto, la paralela.
insert into users (id, telegram_id, display_name, auth_user_id, ves_rate_source) values
  ('00000000-0000-0000-0000-0000000000a1', 12001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001',
   'bcv'),
  ('00000000-0000-0000-0000-0000000000b2', 12002, 'Beto', 'bbbbbbbb-0000-0000-0000-000000000002',
   'parallel');

-- La BCV lleva 10 horas sin datos (vieja); la paralela es de hace 1 hora; P2P no hay.
insert into exchange_rates (currency, source, usd_per_unit, fetched_at) values
  ('VES', 'bcv', 0.0016, now() - interval '10 hours'),
  ('VES', 'parallel', 0.0010, now() - interval '1 hour');

-- 10.000 Bs para cada uno.
insert into transactions (user_id, account_id, currency, kind, amount, usd_per_unit,
                          rate_source, amount_usd)
select u.id, a.id, 'VES', 'income', 10000, 0.001, 'parallel', 10
from users u join accounts a on a.user_id = u.id and a.currency = 'VES'
where u.telegram_id in (12001, 12002);

-- Deudas de Ana: a Miguel 20 USD pendientes y 5 USD ya pagados; Luisa le debe 50.000 COP y
-- pagó 10.000. Beto le debe 99 USD a alguien (Ana no debe verlo).
insert into debts (id, user_id, direction, counterparty, currency, amount, usd_per_unit,
                   rate_source, amount_usd) values
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'i_owe',
   'Miguel', 'USD', 20, 1, 'pivot', 20),
  ('d0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'i_owe',
   'miguel ', 'USD', 5, 1, 'pivot', 5),
  ('d0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1',
   'owed_to_me', 'Luisa', 'COP', 50000, 0.00025, 'fx', 12.5),
  ('d0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000b2', 'i_owe',
   'Carla', 'USD', 99, 1, 'pivot', 99);
insert into debt_payments (user_id, debt_id, currency, amount) values
  ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000002', 'USD', 5),
  ('00000000-0000-0000-0000-0000000000a1', 'd0000000-0000-0000-0000-000000000003', 'COP', 10000);

-- Cambios de Ana: +2 % y −1 % contra la referencia, uno sin referencia y uno borrado (+50 %).
-- Beto: uno de +10 %. Van de USDT a COP para no mover los Bs que valora la prueba 1.
insert into exchanges (user_id, from_account_id, to_account_id, from_amount, to_amount,
                       effective_rate, reference_rate, deleted_at)
select u.id, f.id, t.id, 100, v.to_amount, v.to_amount / 100, v.reference, v.deleted_at
from users u
join accounts f on f.user_id = u.id and f.currency = 'USDT'
join accounts t on t.user_id = u.id and t.currency = 'COP'
join (values
  (12001, 102000::numeric, 1000::numeric, null::timestamptz),
  (12001, 99000, 1000, null),
  (12001, 98000, null, null),
  (12001, 150000, 1000, now()),
  (12002, 110000, 1000, null)
) as v (telegram_id, to_amount, reference, deleted_at) on v.telegram_id = u.telegram_id;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- 1. La tasa del Bs, como el bot: la BCV de Ana está vieja y se usa la paralela fresca.
select is(
  (select (rate_source, usd_per_unit, balance_usd, rate_stale, rate_replaced)::text
   from account_balances_usd where currency = 'VES'),
  '(parallel,0.0010000000,10.000000,f,bcv)',
  'con la BCV vieja, los Bs de Ana usan la paralela fresca y avisan que reemplazó la BCV'
);
select is(
  (select rate_replaced from account_balances_usd where currency = 'USD'), null,
  'las otras monedas nunca reemplazan fuente'
);

-- 2. Lo pendiente de las deudas, sumado en la base.
select is(
  (select count(*)::int from debt_pending_totals), 2,
  'Ana ve solo sus grupos pendientes (sin la deuda pagada ni la de Beto)'
);
select is(
  (select (remaining, debts)::text from debt_pending_totals
   where direction = 'i_owe' and currency = 'USD' and counterparty_key = 'miguel'),
  '(20.000000,1)', 'a Miguel le debe 20 USD: la de 5 ya está pagada'
);
select is(
  (select remaining from debt_pending_totals where direction = 'owed_to_me'),
  40000::numeric, 'Luisa le debe lo que falta: 50.000 − 10.000 COP'
);

-- 3. El promedio de los cambios, sobre todos y sin los borrados ni los que no tienen referencia.
select is(
  (select (exchanges, compared, avg_difference_pct)::text from exchange_stats),
  '(3,2,0.50)', 'Ana: 3 cambios, 2 con referencia, promedio de +2 % y −1 %'
);
select is((select count(*)::int from exchange_stats), 1, 'Ana no ve el promedio de Beto');

-- 4. Beto, con su paralela fresca, no reemplaza nada.
select set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(
  (select (rate_source, rate_stale, rate_replaced)::text from account_balances_usd
   where currency = 'VES'),
  '(parallel,f,)', 'con su fuente fresca, Beto la usa y no hay aviso'
);
select is(
  (select avg_difference_pct from exchange_stats), 10.00::numeric,
  'Beto ve su propio promedio'
);

-- 5. Sin ninguna fuente fresca se usa la primera que exista en el orden del bot, vieja.
reset role;
update exchange_rates set fetched_at = now() - interval '8 hours'
where currency = 'VES' and source = 'parallel';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(
  (select (rate_source, rate_stale, rate_replaced)::text from account_balances_usd
   where currency = 'VES'),
  '(bcv,t,)', 'si todas están viejas, Ana vuelve a su BCV y se marca vieja'
);

-- 6. Sin sesión no se ve nada.
reset role;
set local role anon;
select throws_ok(
  'select * from debt_pending_totals', '42501', null, 'anon no puede leer los totales de deudas'
);
select throws_ok(
  'select * from exchange_stats', '42501', null, 'anon no puede leer el promedio de cambios'
);

select * from finish();
rollback;
