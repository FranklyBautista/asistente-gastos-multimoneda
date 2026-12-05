-- Saldo de la moneda antes y después de un movimiento (migración 20261202120000): suma las
-- cuentas de esa moneda sin las archivadas, cuenta movimientos y cambios anteriores con un
-- orden estable y solo ve los datos de quien pregunta.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
-- Desde 20261204120000 todo movimiento lleva concepto. Los de prueba que no lo necesitan
-- toman este por defecto (se revierte con la prueba).
alter table transactions alter column description set default 'movimiento de prueba';

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'carla@example.com');
insert into users (id, telegram_id, display_name, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000a1', 16001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000000c3', 16003, 'Carla', 'aaaaaaaa-0000-0000-0000-000000000003');

-- Ana tiene dos cuentas en Bs (efectivo con 1.000 de saldo inicial y un banco con 500) y una
-- tercera archivada con 9.999, que no cuenta en el saldo de la moneda.
update accounts set opening_balance = 1000
where user_id = '00000000-0000-0000-0000-0000000000a1' and currency = 'VES';
insert into accounts (id, user_id, name, currency, kind, opening_balance, archived) values
  ('00000000-0000-0000-0000-00000000ba01', '00000000-0000-0000-0000-0000000000a1', 'banco Bs',
   'VES', 'bank', 500, false),
  ('00000000-0000-0000-0000-00000000ba02', '00000000-0000-0000-0000-0000000000a1', 'viejo Bs',
   'VES', 'bank', 9999, true);

create temp table ids as
select
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and name = 'efectivo Bs') as ana_ves,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'
     and currency = 'USD') as ana_usd,
  (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000c3'
     and currency = 'USD') as carla_usd;

-- Hace 6 días, un gasto en la cuenta archivada; hace 5, uno borrado; hace 3, un ingreso de
-- 2.000; hace 2, un cambio de 10 USD a 3.000 Bs al banco; hace 1, un gasto de 1.500 en el
-- banco y, en el mismo instante (un mensaje con dos movimientos), otro de 100 creado después.
insert into transactions (id, user_id, account_id, currency, kind, amount, occurred_at,
                          created_at, usd_per_unit, rate_source, amount_usd, deleted_at)
select v.id::uuid, '00000000-0000-0000-0000-0000000000a1', v.account::uuid, v.currency, v.kind,
       v.amount, now() - v.ago, now() - v.ago + v.created, 0.001, 'bcv', v.amount * 0.001,
       case when v.deleted then now() end
from (values
  ('00000000-0000-0000-0000-0000000000f0', '00000000-0000-0000-0000-00000000ba02', 'VES',
   'expense', 1, interval '6 days', interval '0', false),
  ('00000000-0000-0000-0000-0000000000f1', (select ana_ves from ids)::text, 'VES',
   'expense', 200, interval '5 days', interval '0', true),
  ('00000000-0000-0000-0000-0000000000f2', (select ana_ves from ids)::text, 'VES',
   'income', 2000, interval '3 days', interval '0', false),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-00000000ba01', 'VES',
   'expense', 1500, interval '1 day', interval '0', false),
  ('00000000-0000-0000-0000-0000000000f4', (select ana_ves from ids)::text, 'VES',
   'expense', 100, interval '1 day', interval '1 second', false)
) as v(id, account, currency, kind, amount, ago, created, deleted);
insert into exchanges (user_id, from_account_id, to_account_id, from_amount, to_amount,
                       effective_rate, occurred_at)
values ('00000000-0000-0000-0000-0000000000a1', (select ana_usd from ids),
        '00000000-0000-0000-0000-00000000ba01', 10, 3000, 300, now() - interval '2 days');
-- En dólares, un gasto de 5 hoy, después del cambio que sacó 10; y Carla tiene el suyo.
insert into transactions (id, user_id, account_id, currency, kind, amount, usd_per_unit,
                          rate_source, amount_usd)
values
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1',
   (select ana_usd from ids), 'USD', 'expense', 5, 1, 'pivot', 5),
  ('00000000-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-0000000000c3',
   (select carla_usd from ids), 'USD', 'income', 50, 1, 'pivot', 50);

select ok(
  not has_function_privilege('anon', 'balance_around_transaction(uuid)', 'execute'),
  'anon no puede llamarla'
);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select results_eq(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f2')$$,
  $$values ('VES'::text, 1500::numeric, 3500::numeric)$$,
  'el ingreso parte de los saldos iniciales, sin la cuenta archivada ni lo borrado'
);
select results_eq(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f3')$$,
  $$values ('VES'::text, 6500::numeric, 5000::numeric)$$,
  'suma las dos cuentas de la moneda y lo recibido en el cambio'
);
select results_eq(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f4')$$,
  $$values ('VES'::text, 5000::numeric, 4900::numeric)$$,
  'en el mismo instante, el creado después va después'
);
select results_eq(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f5')$$,
  $$values ('USD'::text, -10::numeric, -15::numeric)$$,
  'en dólares cuenta lo entregado en el cambio'
);
select results_eq(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f0')$$,
  $$values ('VES'::text, 11499::numeric, 11498::numeric)$$,
  'un movimiento de la cuenta archivada incluye esa cuenta'
);
select is_empty(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f1')$$,
  'un movimiento borrado no tiene saldo'
);
select is_empty(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-0000000000f6')$$,
  'el movimiento de otra persona no se ve'
);
select is_empty(
  $$select * from balance_around_transaction('00000000-0000-0000-0000-000000000999')$$,
  'un id que no existe no devuelve filas'
);

select * from finish();
rollback;
