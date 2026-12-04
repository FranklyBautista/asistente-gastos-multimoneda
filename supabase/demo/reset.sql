-- Cuenta demo de /descargar (Fase 15): la crea si no existe y la deja como nueva, con unos
-- 75 días de movimientos, cambios, deudas y topes que terminan hoy. La corre cada hora el
-- workflow `demo` contra producción, y a mano en local:
--
--   Get-Content supabase\demo\reset.sql | docker exec -i supabase_db_gastos-multimoneda psql -U postgres -v ON_ERROR_STOP=1
--
-- La contraseña es pública a propósito (está en web/src/lib/site.ts y en la página): los
-- visitantes pueden anotar, pagar y borrar, y también cambiarla por la API de Auth. Por eso
-- cada corrida devuelve el correo y la contraseña, y borra todo lo que anotaron.
-- Solo toca la cuenta demo: cada borrado filtra por su id o por su correo.
--
-- Va en una sola transacción: si algo falla (por ejemplo, no hay tasas), la demo queda como
-- estaba. Los datos entran por las mismas funciones que usan la app y la web, con la sesión
-- de la demo, así que pasan por las mismas reglas y toman la tasa de ahora.

\set ON_ERROR_STOP on
begin;

-- 1. Cuenta de Supabase Auth, confirmada y con la contraseña publicada.
--    Los tokens van como '' y no null: Auth falla al leer un usuario con tokens en null.
delete from auth.users
where email = 'demo@example.com' and id <> 'dddddddd-0000-4000-8000-000000000001';

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, reauthentication_token, phone_change, phone_change_token
) values (
  '00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'demo@example.com',
  extensions.crypt('probar-la-demo', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"display_name":"Cuenta demo"}', now(), now(),
  '', '', '', '', '', '', '', ''
)
on conflict (id) do update set
  email = excluded.email,
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = coalesce(auth.users.email_confirmed_at, now()),
  email_change = '',
  email_change_token_new = '',
  email_change_token_current = '',
  email_change_confirm_status = 0,
  recovery_token = '',
  reauthentication_token = '',
  phone = null,
  phone_change = '',
  phone_change_token = '',
  banned_until = null,
  raw_user_meta_data = excluded.raw_user_meta_data,
  updated_at = now();

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (
  'dddddddd-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
  '{"sub":"dddddddd-0000-4000-8000-000000000001","email":"demo@example.com","email_verified":true}',
  'email', now(), now()
)
on conflict (provider_id, provider) do update set
  identity_data = excluded.identity_data, updated_at = now();

-- 2. Usuario del bot, desde cero: borrarlo se lleva en cascada todo lo que anotaron los
--    visitantes. telegram_id negativo: ninguna cuenta de Telegram lo tiene, así que el bot
--    nunca le escribe, y la marca is_demo impide borrarla desde la app.
delete from public.users where id = 'dddddddd-0000-4000-8000-0000000000a1' or telegram_id = -1;

insert into public.users (
  id, telegram_id, display_name, timezone, default_currency, ves_rate_source,
  onboarded_at, auth_user_id, is_demo
) values (
  'dddddddd-0000-4000-8000-0000000000a1', -1, 'Cuenta demo', 'America/Caracas', 'USD',
  'parallel', now() - interval '80 days', 'dddddddd-0000-4000-8000-000000000001', true
);
-- El trigger ya creó una cuenta por moneda; se agrega un banco en Bs y saldos iniciales.
insert into public.accounts (user_id, name, currency, kind)
values ('dddddddd-0000-4000-8000-0000000000a1', 'Banco Bs', 'VES', 'bank');

-- Montos en Bs y pesos a partir de la tasa de hoy, para que sigan siendo creíbles aunque
-- el bolívar se mueva. Se pasan a la sesión de la demo como ajustes de la transacción.
select set_config('demo.usd_per_ves',
  (select usd_per_unit from public.current_rate('dddddddd-0000-4000-8000-0000000000a1', 'VES'))::text,
  true);
select set_config('demo.usd_per_cop',
  (select usd_per_unit from public.current_rate('dddddddd-0000-4000-8000-0000000000a1', 'COP'))::text,
  true);
select set_config('demo.usd_per_usdt',
  (select usd_per_unit from public.current_rate('dddddddd-0000-4000-8000-0000000000a1', 'USDT'))::text,
  true);
do $$
begin
  if current_setting('demo.usd_per_ves', true) is null
     or current_setting('demo.usd_per_cop', true) is null
     or current_setting('demo.usd_per_usdt', true) is null then
    raise exception 'demo: faltan tasas de VES, COP o USDT';
  end if;
end;
$$;

update public.accounts a set opening_balance = case a.name
    when 'efectivo USD' then 350
    when 'wallet USDT' then 250
    when 'efectivo COP' then round(40 / current_setting('demo.usd_per_cop')::numeric, -3)
    when 'Banco Bs' then round(120 / current_setting('demo.usd_per_ves')::numeric, -1)
    when 'efectivo Bs' then round(45 / current_setting('demo.usd_per_ves')::numeric, -1)
  end
where a.user_id = 'dddddddd-0000-4000-8000-0000000000a1';

-- Topes del mes (la app no los escribe: los pone el bot con «tope de 300 en comida»).
insert into public.budgets (user_id, category_id, limit_usd)
select 'dddddddd-0000-4000-8000-0000000000a1', c.id, t.limit_usd
from (values ('comida', 300), ('transporte', 60), ('ocio', 80)) as t(name, limit_usd)
join public.categories c on c.name = t.name and c.user_id is null and c.kind = 'expense';

-- 3. Desde aquí, la sesión de la demo: las mismas funciones que usan la app y la web.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-4000-8000-000000000001","role":"authenticated"}', true);

do $$
declare
  v_ves numeric := current_setting('demo.usd_per_ves')::numeric;
  v_cop numeric := current_setting('demo.usd_per_cop')::numeric;
  v_usdt numeric := current_setting('demo.usd_per_usdt')::numeric;
  v_today date := (now() at time zone 'America/Caracas')::date;
  a_usd uuid; a_usdt uuid; a_cop uuid; a_cash_bs uuid; a_bank_bs uuid;
  c_food uuid; c_transport uuid; c_services uuid; c_fun uuid; c_health uuid;
  c_salary uuid; c_other_income uuid;
  v_day date;
  v_back integer;
  v_debt uuid;

begin
  select id into a_usd from public.accounts where name = 'efectivo USD';
  select id into a_usdt from public.accounts where name = 'wallet USDT';
  select id into a_cop from public.accounts where name = 'efectivo COP';
  select id into a_cash_bs from public.accounts where name = 'efectivo Bs';
  select id into a_bank_bs from public.accounts where name = 'Banco Bs';
  select id into c_food from public.categories where name = 'comida' and user_id is null;
  select id into c_transport from public.categories where name = 'transporte' and user_id is null;
  select id into c_services from public.categories where name = 'servicios' and user_id is null;
  select id into c_fun from public.categories where name = 'ocio' and user_id is null;
  select id into c_health from public.categories where name = 'salud' and user_id is null;
  select id into c_salary from public.categories where name = 'salario' and user_id is null;
  select id into c_other_income from public.categories where name = 'otros ingresos' and user_id is null;

  for v_back in reverse 74..0 loop
    v_day := v_today - v_back;

    -- Ingresos: quincena en USDT, un trabajo aparte en dólares a fin de mes.
    if extract(day from v_day) in (1, 16) then
      perform public.create_transaction('income', 450, a_usdt, c_salary, 'quincena',
        least(now(), (v_day + time '09:00') at time zone 'America/Caracas'));
    end if;
    if extract(day from v_day) = 27 then
      perform public.create_transaction('income', 150, a_usd, c_other_income,
        'diseño de un logo para un cliente',
        least(now(), (v_day + time '18:00') at time zone 'America/Caracas'));
    end if;

    -- Cada dos semanas, vender USDT para tener bolívares en el banco, un poco por debajo de
    -- la tasa de referencia (como en la vida real).
    if v_back % 14 = 2 then
      perform public.create_exchange(a_usdt, a_bank_bs, 120,
        round(120 * v_usdt / v_ves * (0.979 + (v_back % 4) * 0.004), 2),
        least(now(), (v_day + time '10:00') at time zone 'America/Caracas'));
    end if;

    -- De lunes a viernes: pasaje por pago móvil y almuerzo, que alterna dólares y bolívares.
    if extract(isodow from v_day) <= 5 then
      perform public.create_transaction('expense',
        round((0.6 + (v_back % 3) * 0.2) / v_ves, -1), a_bank_bs, c_transport, 'pasaje',
        least(now(), (v_day + time '07:40') at time zone 'America/Caracas'));
      if v_back % 2 = 0 then
        perform public.create_transaction('expense', 6 + (v_back % 4), a_usd, c_food, 'almuerzo',
          least(now(), (v_day + time '12:45') at time zone 'America/Caracas'));
      else
        perform public.create_transaction('expense',
          round((5 + (v_back % 3)) / v_ves, -1), a_bank_bs, c_food, 'almuerzo en la oficina',
          least(now(), (v_day + time '12:30') at time zone 'America/Caracas'));
      end if;
    end if;

    -- Sábado: mercado de la semana con el banco y una salida.
    if extract(isodow from v_day) = 6 then
      perform public.create_transaction('expense',
        round((32 + (v_back % 5) * 2) / v_ves, -1), a_bank_bs, c_food, 'mercado de la semana',
        least(now(), (v_day + time '10:15') at time zone 'America/Caracas'));
      perform public.create_transaction('expense', 12 + (v_back % 3) * 4,
        case when v_back % 2 = 0 then a_usd else a_usdt end, c_fun,
        case when v_back % 3 = 0 then 'cine con amigos' when v_back % 3 = 1 then 'pizza'
             else 'entradas al partido' end,
        least(now(), (v_day + time '20:30') at time zone 'America/Caracas'));
    end if;

    -- Cada diez días, un taxi en pesos (viajes a Cúcuta).
    if v_back % 10 = 3 then
      perform public.create_transaction('expense', round(5 / v_cop, -3), a_cop, c_transport,
        'taxi en Cúcuta',
        least(now(), (v_day + time '16:00') at time zone 'America/Caracas'));
    end if;

    -- Servicios del mes y farmacia.
    if extract(day from v_day) = 5 then
      perform public.create_transaction('expense', 25, a_usd, c_services, 'internet',
        least(now(), (v_day + time '11:00') at time zone 'America/Caracas'));
    end if;
    if extract(day from v_day) = 8 then
      perform public.create_transaction('expense', round(6 / v_ves, -1), a_bank_bs, c_services,
        'luz y agua', least(now(), (v_day + time '11:00') at time zone 'America/Caracas'));
    end if;
    if extract(day from v_day) = 12 then
      perform public.create_transaction('expense', 10, a_usdt, c_services, 'plan del teléfono',
        least(now(), (v_day + time '11:00') at time zone 'America/Caracas'));
    end if;
    if v_back % 20 = 7 then
      perform public.create_transaction('expense', round(8 / v_ves, -1), a_cash_bs, c_health,
        'farmacia', least(now(), (v_day + time '19:00') at time zone 'America/Caracas'));
    end if;
  end loop;

  -- Otros cambios: comprar pesos y pasar USDT a dólares en efectivo.
  perform public.create_exchange(a_usd, a_cop, 50, round(50 / v_cop * 0.97, -3),
    now() - interval '18 days');
  perform public.create_exchange(a_usdt, a_usd, 80, round(80 * v_usdt * 0.99, 2),
    now() - interval '6 days');

  -- Deudas: una que debes a medio pagar, una que te deben y otra ya cobrada (tachada).
  select d.id into v_debt from public.create_debt('i_owe', 'Miguel', 'USD', 40,
    'préstamo para el repuesto del carro', null, now() - interval '25 days') d;
  perform public.pay_debt(v_debt, 15, a_usd);
  perform public.create_debt('owed_to_me', 'Luisa', 'COP', round(50 / v_cop, -4),
    'entradas del concierto', null, now() - interval '12 days');
  select d.id into v_debt from public.create_debt('owed_to_me', 'Carlos', 'USD', 30, 'cena',
    null, now() - interval '9 days') d;
  perform public.pay_debt(v_debt, null, a_usd);
end;
$$;

reset role;

select
  (select count(*) from public.transactions where user_id = 'dddddddd-0000-4000-8000-0000000000a1') as movimientos,
  (select count(*) from public.exchanges where user_id = 'dddddddd-0000-4000-8000-0000000000a1') as cambios,
  (select count(*) from public.debts where user_id = 'dddddddd-0000-4000-8000-0000000000a1') as deudas;

commit;
