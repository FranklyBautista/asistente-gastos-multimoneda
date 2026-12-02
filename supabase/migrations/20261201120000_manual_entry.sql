-- Fase 14: registro manual desde la app y la web, por si el bot de Telegram falla.
-- La app y la web no escriben tablas (ADR 0012 y 0018): cada alta es una función
-- `security definer` que valida al dueño y calcula el snapshot en USD en la base, con la
-- misma tasa que usaría el bot. Esta migración trae la tasa y los gastos e ingresos; los
-- cambios, las deudas y el borrado llegan en las siguientes.

-- 1. La tasa que el bot usaría ahora para un usuario y una moneda (gastos.services.rates.
--    for_user): la fuente del Bs del usuario si está fresca (menos de 6 horas); si no, la
--    primera fresca entre paralelo, BCV y P2P; si ninguna lo está, la primera que exista en
--    ese orden, aunque sea vieja. Es la misma regla de account_balances_usd (migración
--    20261128120000); la prueba 140 comprueba que las dos coinciden.
--    `fetched_at` y `rate_replaced` sirven para avisar de una tasa vieja o reemplazada; USD
--    es el pivote y no tiene fecha. Sin tasa para esa moneda no devuelve filas.
--    Es una pieza interna de las funciones de alta: no se expone a la app.
create function current_rate(p_user uuid, p_currency text)
returns table (usd_per_unit numeric, rate_source text, fetched_at timestamptz, rate_replaced text)
language sql
stable
set search_path = ''
as $$
  select 1::numeric, 'pivot'::text, null::timestamptz, null::text
  where p_currency = 'USD'
  union all
  (
    select l.usd_per_unit, l.source, l.fetched_at,
           case when p_currency = 'VES' and l.source <> u.ves_rate_source
                then u.ves_rate_source end
    from public.users u
    cross join lateral (
      select case p_currency
               when 'VES' then array[u.ves_rate_source, 'parallel', 'bcv', 'p2p']
               when 'COP' then array['fx']
               else array['coingecko'] end as sources
    ) c
    join public.latest_rates l on l.currency = p_currency and l.source = any (c.sources)
    where u.id = p_user and p_currency <> 'USD'
    order by l.fetched_at >= now() - interval '6 hours' desc,
             array_position(c.sources, l.source)
    limit 1
  )
$$;
revoke execute on function current_rate(uuid, text) from public, anon, authenticated;

-- 2. Un gasto o ingreso anotado a mano. Las mismas reglas que el bot:
--    - el concepto es obligatorio y no vale uno genérico como «gasto» o «pago» (ADR 0020,
--      GENERIC_CONCEPTS en gastos.domain.transaction);
--    - el monto es mayor que 0 y menor que 1e14 (MAX_AMOUNT);
--    - la tasa es la de ahora aunque la fecha sea pasada, como cuando el bot anota «ayer
--      gasté 15»;
--    - «pago de deudas» y «cobro de deudas» quedan fuera: esos movimientos van con su pago
--      de deuda, o la deuda no baja.
--    raw_text queda vacío: no hubo mensaje que guardar. Devuelve el movimiento y la tasa
--    usada, para que la app avise si era vieja.
create function create_transaction(
  p_kind text,
  p_amount numeric,
  p_account_id uuid,
  p_category_id uuid,
  p_description text,
  p_occurred_at timestamptz default null
) returns table (
  id uuid,
  occurred_at timestamptz,
  amount_usd numeric,
  rate_source text,
  rate_fetched_at timestamptz,
  rate_stale boolean,
  rate_replaced text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select public.app_user_id());
  -- Sin typmod, como en edit_transaction: así 1e14 o más llega a la validación de abajo.
  v_amount numeric := round(p_amount, 6);
  v_description text := left(regexp_replace(btrim(coalesce(p_description, '')), '\s+', ' ', 'g'), 200);
  v_account public.accounts%rowtype;
  v_category public.categories%rowtype;
  v_rate record;
  v_amount_usd numeric;
  v_id uuid;
  v_occurred timestamptz;
begin
  if v_user is null then
    raise exception 'not_linked' using errcode = '28000';
  end if;
  if p_kind is null or p_kind not in ('expense', 'income') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount >= 1e14 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if v_description = '' or lower(v_description) in (
    'algo', 'cobro', 'compra', 'dinero', 'gasto', 'gastos', 'ingreso', 'ingresos',
    'movimiento', 'otro', 'otros', 'pago', 'pago recibido', 'pagos', 'plata',
    'sin descripción', 'varios'
  ) then
    raise exception 'missing_concept' using errcode = '22023';
  end if;
  -- Unos minutos de margen por la hora del teléfono; el futuro no.
  if p_occurred_at > now() + interval '5 minutes' then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  select * into v_account from public.accounts a
  where a.id = p_account_id and a.user_id = v_user and not a.archived;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  select * into v_category from public.categories c
  where c.id = p_category_id and (c.user_id is null or c.user_id = v_user);
  if not found or v_category.kind <> p_kind then
    raise exception 'category_mismatch' using errcode = '22023';
  end if;
  if v_category.user_id is null and v_category.name in ('pago de deudas', 'cobro de deudas') then
    raise exception 'debt_category' using errcode = '22023';
  end if;

  select * into v_rate from public.current_rate(v_user, v_account.currency);
  if not found then
    raise exception 'rate_unavailable' using errcode = 'P0002';
  end if;
  v_amount_usd := round(v_amount * v_rate.usd_per_unit, 6);

  insert into public.transactions (
    user_id, account_id, currency, kind, amount, category_id, description, occurred_at,
    usd_per_unit, rate_source, amount_usd
  ) values (
    v_user, v_account.id, v_account.currency, p_kind, v_amount, v_category.id, v_description,
    coalesce(p_occurred_at, now()), v_rate.usd_per_unit, v_rate.rate_source, v_amount_usd
  )
  returning transactions.id, transactions.occurred_at into v_id, v_occurred;

  return query select
    v_id, v_occurred, v_amount_usd, v_rate.rate_source, v_rate.fetched_at,
    coalesce(v_rate.fetched_at < now() - interval '6 hours', false), v_rate.rate_replaced;
end;
$$;
revoke execute on function create_transaction(text, numeric, uuid, uuid, text, timestamptz)
  from public, anon;
grant execute on function create_transaction(text, numeric, uuid, uuid, text, timestamptz)
  to authenticated;
