-- Borrar la cuenta (migración 20261204130000): delete_my_account se lleva al usuario del bot
-- con todo lo suyo y la cuenta de Auth, no toca a nadie más y no deja borrar la cuenta demo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'beto@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'sinvinculo@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'demo@example.com');
insert into users (id, telegram_id, display_name, auth_user_id, is_demo) values
  ('00000000-0000-0000-0000-0000000000a1', 9001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001', false),
  ('00000000-0000-0000-0000-0000000000b1', 9002, 'Beto', 'aaaaaaaa-0000-0000-0000-000000000002', false),
  ('00000000-0000-0000-0000-0000000000d1', -1, 'Demo', 'aaaaaaaa-0000-0000-0000-000000000004', true);

-- Ana tiene de todo: un gasto con su corrección, un cambio, una deuda con un pago y su
-- movimiento, un tope, un resumen semanal y un código de vinculación.
insert into transactions (id, user_id, account_id, currency, kind, amount, category_id,
                          description, usd_per_unit, rate_source, amount_usd)
select case u.telegram_id when 9001 then '11111111-0000-0000-0000-000000000001'::uuid
                          else '11111111-0000-0000-0000-000000000003'::uuid end,
       u.id, a.id, 'USD', 'expense', 10,
       (select id from categories where name = 'comida' and user_id is null),
       'almuerzo', 1, 'pivot', 10
from users u join accounts a on a.user_id = u.id and a.currency = 'USD'
where u.telegram_id in (9001, 9002);
insert into corrections (user_id, transaction_id, raw_text, field, new_value)
values ('00000000-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-000000000001',
        'eso fue comida', 'category', 'comida');
insert into exchanges (user_id, from_account_id, to_account_id, from_amount, to_amount,
                       effective_rate)
select '00000000-0000-0000-0000-0000000000a1',
       (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1' and currency = 'USDT'),
       (select id from accounts where user_id = '00000000-0000-0000-0000-0000000000a1' and currency = 'USD'),
       10, 9.9, 0.99;
insert into debts (id, user_id, direction, counterparty, currency, amount, usd_per_unit,
                   rate_source, amount_usd)
values ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
        'i_owe', 'Miguel', 'USD', 40, 1, 'pivot', 40);
insert into transactions (id, user_id, account_id, currency, kind, amount, category_id,
                          description, usd_per_unit, rate_source, amount_usd)
select '11111111-0000-0000-0000-000000000002', u.id, a.id, 'USD', 'expense', 15,
       (select id from categories where name = 'pago de deudas' and user_id is null),
       'pago a Miguel', 1, 'pivot', 15
from users u join accounts a on a.user_id = u.id and a.currency = 'USD'
where u.telegram_id = 9001;
insert into debt_payments (user_id, debt_id, currency, amount, transaction_id)
values ('00000000-0000-0000-0000-0000000000a1', '22222222-0000-0000-0000-000000000001',
        'USD', 15, '11111111-0000-0000-0000-000000000002');
insert into budgets (user_id, category_id, limit_usd)
values ('00000000-0000-0000-0000-0000000000a1',
        (select id from categories where name = 'comida' and user_id is null), 200);
insert into weekly_summaries (user_id, week_start)
values ('00000000-0000-0000-0000-0000000000a1', date '2026-11-23');
insert into link_codes (code, user_id, expires_at)
values ('ABCDEFGH', '00000000-0000-0000-0000-0000000000a1', now() + interval '10 minutes');

select has_column('users', 'is_demo', 'users tiene la marca de cuenta demo');
select is(
  (select is_demo from users where telegram_id = 9002), false,
  'una cuenta nueva no es demo'
);
select ok(
  not has_function_privilege('anon', 'delete_my_account()', 'execute'),
  'anon no puede borrar cuentas'
);

set local role authenticated;

-- Sin sesión no hay a quién borrar.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$select delete_my_account()$$, '28000', 'not_authenticated',
  'sin sesión no borra nada');

-- La demo no se puede borrar desde la app ni la web.
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$select delete_my_account()$$, '42501', 'demo_account',
  'la cuenta demo no se puede borrar');

select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$select delete_my_account()$$, 'Ana borra su cuenta');

-- Una cuenta web sin vincular también se puede borrar: solo tiene la de Auth.
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000003","role":"authenticated"}', true);
select lives_ok($$select delete_my_account()$$, 'una cuenta sin vincular se borra');

reset role;

select is((select count(*)::int from users where telegram_id = 9001), 0,
  'el usuario del bot de Ana ya no existe');
select is((select count(*)::int from auth.users where email = 'ana@example.com'), 0,
  'su cuenta de Auth tampoco');
select is(
  (select count(*)::int from transactions where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from exchanges where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from accounts where user_id = '00000000-0000-0000-0000-0000000000a1'),
  0, 'sin movimientos, cambios ni cuentas');
select is(
  (select count(*)::int from debts where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from debt_payments where user_id = '00000000-0000-0000-0000-0000000000a1'),
  0, 'sin deudas ni pagos');
select is(
  (select count(*)::int from budgets where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from corrections where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from weekly_summaries where user_id = '00000000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from link_codes where user_id = '00000000-0000-0000-0000-0000000000a1'),
  0, 'sin topes, correcciones, resúmenes ni códigos de vinculación');
select is((select count(*)::int from auth.users where email = 'sinvinculo@example.com'), 0,
  'la cuenta sin vincular ya no existe');

select is(
  (select count(*)::int from transactions where user_id = '00000000-0000-0000-0000-0000000000b1'),
  1, 'el movimiento de Beto queda intacto');
select is((select count(*)::int from auth.users where email = 'beto@example.com'), 1,
  'la cuenta de Auth de Beto queda intacta');
select is((select count(*)::int from users where is_demo), 1, 'la demo sigue ahí');

select * from finish();
rollback;
