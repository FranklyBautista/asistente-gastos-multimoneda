-- Concepto obligatorio en la base (migración 20261204120000): ningún movimiento queda sin
-- concepto, y edit_transaction permite corregirlo con las mismas reglas que el bot.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ana@example.com');
insert into users (id, telegram_id, display_name, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000a1', 17001, 'Ana', 'aaaaaaaa-0000-0000-0000-000000000001');

-- Un gasto viejo con concepto genérico («gasto»), como los de antes del ADR 0020.
insert into transactions (id, user_id, account_id, currency, kind, amount, category_id,
                          description, usd_per_unit, rate_source, amount_usd)
select '11111111-0000-0000-0000-000000000001', u.id, a.id, 'USD', 'expense', 5,
       (select c.id from categories c where c.user_id is null and c.name = 'comida'),
       'gasto', 1, 'pivot', 5
from users u join accounts a on a.user_id = u.id and a.currency = 'USD'
where u.telegram_id = 17001;

-- La restricción: ni nulo ni en blanco, venga de donde venga el insert.
select throws_ok(
  $$insert into transactions (user_id, account_id, currency, kind, amount, usd_per_unit,
                              rate_source, amount_usd)
    select u.id, a.id, 'USD', 'expense', 1, 1, 'pivot', 1
    from users u join accounts a on a.user_id = u.id and a.currency = 'USD'
    where u.telegram_id = 17001$$,
  '23514', null, 'sin concepto no se guarda'
);
select throws_ok(
  $$update transactions set description = '   '
    where id = '11111111-0000-0000-0000-000000000001'$$,
  '23514', null, 'un concepto en blanco tampoco'
);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- Sin p_description, la edición de siempre deja el concepto como está.
select is(
  edit_transaction('11111111-0000-0000-0000-000000000001', 'expense', 5,
    (select id from accounts where currency = 'USD'),
    (select id from categories where name = 'comida' and user_id is null)),
  0, 'sin cambios y sin concepto nuevo no cambia nada'
);

select throws_ok(
  $$select edit_transaction('11111111-0000-0000-0000-000000000001', 'expense', 5,
      (select id from accounts where currency = 'USD'),
      (select id from categories where name = 'comida' and user_id is null), '  ')$$,
  '22023', 'missing_concept', 'un concepto vacío se rechaza'
);
select throws_ok(
  $$select edit_transaction('11111111-0000-0000-0000-000000000001', 'expense', 5,
      (select id from accounts where currency = 'USD'),
      (select id from categories where name = 'comida' and user_id is null), 'Ingreso')$$,
  '22023', 'missing_concept', 'uno genérico también, sin importar mayúsculas'
);

-- Corregir el concepto: se limpia como en create_transaction y cuenta como un cambio.
select is(
  edit_transaction('11111111-0000-0000-0000-000000000001', 'expense', 5,
    (select id from accounts where currency = 'USD'),
    (select id from categories where name = 'comida' and user_id is null),
    '  almuerzo   con  Ana '),
  1, 'corregir solo el concepto cuenta como un cambio'
);
select is(
  (select description from transactions where id = '11111111-0000-0000-0000-000000000001'),
  'almuerzo con Ana', 'el concepto queda limpio'
);
select is(
  (select count(*)::int from corrections
   where transaction_id = '11111111-0000-0000-0000-000000000001'),
  0, 'el concepto no va a corrections (el prompt del bot no lo usa)'
);

-- Concepto y monto juntos: dos cambios, y solo el monto va a corrections.
select is(
  edit_transaction('11111111-0000-0000-0000-000000000001', 'expense', 7,
    (select id from accounts where currency = 'USD'),
    (select id from categories where name = 'comida' and user_id is null), 'almuerzo'),
  2, 'concepto y monto son dos cambios'
);
select is(
  (select array_agg(field) from corrections
   where transaction_id = '11111111-0000-0000-0000-000000000001'),
  array['amount'], 'solo el monto queda como corrección'
);

reset role;
select ok(
  not has_function_privilege('anon', 'edit_transaction(uuid, text, numeric, uuid, uuid, text)',
                             'execute'),
  'anon no puede editar'
);

select * from finish();
rollback;
