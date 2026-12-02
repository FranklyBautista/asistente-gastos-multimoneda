-- Fase 14, segunda parte: cambios entre monedas, deudas, pagos de deudas y borrar lo anotado
-- por error, desde la app y la web. Como create_transaction (migración 20261201120000), cada
-- alta es una función security definer con las mismas reglas que el bot y la tasa de
-- current_rate. Los triggers de debt_payments siguen siendo la última palabra.

-- 1. Un cambio entre monedas con los dos montos (lo entregado y lo recibido). La tasa
--    efectiva y la de referencia van «destino por 1 de origen», como en el bot
--    (gastos.domain.exchange); sin tasa de alguna de las dos monedas no hay referencia, pero
--    el cambio se guarda igual. `rate_stale` avisa si alguna de las tasas usadas era vieja.
create function create_exchange(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_from_amount numeric,
  p_to_amount numeric,
  p_occurred_at timestamptz default null
) returns table (
  id uuid,
  occurred_at timestamptz,
  effective_rate numeric,
  reference_rate numeric,
  difference_pct numeric,
  rate_stale boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select public.app_user_id());
  v_from_amount numeric := round(p_from_amount, 6);
  v_to_amount numeric := round(p_to_amount, 6);
  v_from public.accounts%rowtype;
  v_to public.accounts%rowtype;
  v_from_rate record;
  v_to_rate record;
  v_effective numeric;
  v_reference numeric;
  v_stale boolean := false;
  v_id uuid;
  v_occurred timestamptz;
begin
  if v_user is null then
    raise exception 'not_linked' using errcode = '28000';
  end if;
  if v_from_amount is null or v_from_amount <= 0 or v_from_amount >= 1e14
     or v_to_amount is null or v_to_amount <= 0 or v_to_amount >= 1e14 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_occurred_at > now() + interval '5 minutes' then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  select * into v_from from public.accounts a
  where a.id = p_from_account_id and a.user_id = v_user and not a.archived;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  select * into v_to from public.accounts a
  where a.id = p_to_account_id and a.user_id = v_user and not a.archived;
  if not found then
    raise exception 'account_not_found' using errcode = 'P0002';
  end if;
  -- Mover plata entre dos cuentas de la misma moneda no es un cambio (el bot tampoco lo anota).
  if v_from.currency = v_to.currency then
    raise exception 'same_currency' using errcode = '22023';
  end if;

  v_effective := round(v_to_amount / v_from_amount, 10);
  select * into v_from_rate from public.current_rate(v_user, v_from.currency);
  if found then
    select * into v_to_rate from public.current_rate(v_user, v_to.currency);
    if found then
      v_reference := round(v_from_rate.usd_per_unit / v_to_rate.usd_per_unit, 10);
      v_stale := coalesce(v_from_rate.fetched_at < now() - interval '6 hours', false)
              or coalesce(v_to_rate.fetched_at < now() - interval '6 hours', false);
    end if;
  end if;

  insert into public.exchanges (
    user_id, from_account_id, to_account_id, from_amount, to_amount, effective_rate,
    reference_rate, occurred_at
  ) values (
    v_user, v_from.id, v_to.id, v_from_amount, v_to_amount, v_effective, v_reference,
    coalesce(p_occurred_at, now())
  )
  returning exchanges.id, exchanges.occurred_at into v_id, v_occurred;

  return query select
    v_id, v_occurred, v_effective, v_reference,
    round((v_effective / v_reference - 1) * 100, 2), v_stale;
end;
$$;
revoke execute on function create_exchange(uuid, uuid, numeric, numeric, timestamptz)
  from public, anon;
grant execute on function create_exchange(uuid, uuid, numeric, numeric, timestamptz)
  to authenticated;

-- 2. Una deuda nueva: «le debo» (i_owe) o «me debe» (owed_to_me), con su snapshot en USD a
--    la tasa de ahora, como el bot. El concepto es opcional, como en el bot; la categoría
--    también, y si va es de gasto (no las de pago o cobro de deudas).
create function create_debt(
  p_direction text,
  p_counterparty text,
  p_currency text,
  p_amount numeric,
  p_description text default null,
  p_category_id uuid default null,
  p_incurred_at timestamptz default null
) returns table (
  id uuid,
  incurred_at timestamptz,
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
  v_amount numeric := round(p_amount, 6);
  v_counterparty text := regexp_replace(btrim(coalesce(p_counterparty, '')), '\s+', ' ', 'g');
  v_description text :=
    nullif(left(regexp_replace(btrim(coalesce(p_description, '')), '\s+', ' ', 'g'), 200), '');
  v_category public.categories%rowtype;
  v_rate record;
  v_amount_usd numeric;
  v_id uuid;
  v_incurred timestamptz;
begin
  if v_user is null then
    raise exception 'not_linked' using errcode = '28000';
  end if;
  if p_direction is null or p_direction not in ('i_owe', 'owed_to_me') then
    raise exception 'invalid_direction' using errcode = '22023';
  end if;
  if length(v_counterparty) not between 1 and 80 then
    raise exception 'invalid_counterparty' using errcode = '22023';
  end if;
  if p_currency is null or p_currency not in ('VES', 'COP', 'USD', 'USDT') then
    raise exception 'invalid_currency' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount >= 1e14 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_incurred_at > now() + interval '5 minutes' then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if p_category_id is not null then
    select * into v_category from public.categories c
    where c.id = p_category_id and (c.user_id is null or c.user_id = v_user);
    if not found or v_category.kind <> 'expense'
       or (v_category.user_id is null and v_category.name = 'pago de deudas') then
      raise exception 'category_mismatch' using errcode = '22023';
    end if;
  end if;

  select * into v_rate from public.current_rate(v_user, p_currency);
  if not found then
    raise exception 'rate_unavailable' using errcode = 'P0002';
  end if;
  v_amount_usd := round(v_amount * v_rate.usd_per_unit, 6);

  insert into public.debts (
    user_id, direction, counterparty, currency, amount, category_id, description,
    incurred_at, usd_per_unit, rate_source, amount_usd
  ) values (
    v_user, p_direction, v_counterparty, p_currency, v_amount, p_category_id, v_description,
    coalesce(p_incurred_at, now()), v_rate.usd_per_unit, v_rate.rate_source, v_amount_usd
  )
  returning debts.id, debts.incurred_at into v_id, v_incurred;

  return query select
    v_id, v_incurred, v_amount_usd, v_rate.rate_source, v_rate.fetched_at,
    coalesce(v_rate.fetched_at < now() - interval '6 hours', false), v_rate.rate_replaced;
end;
$$;
revoke execute on function create_debt(text, text, text, numeric, text, uuid, timestamptz)
  from public, anon;
grant execute on function create_debt(text, text, text, numeric, text, uuid, timestamptz)
  to authenticated;

-- 3. Un pago o cobro de una deuda, con su movimiento si movió plata (como el bot,
--    services.debts._pay):
--    - `p_amount` es lo que baja la deuda, en su moneda; null = todo lo pendiente.
--    - `p_account_id` es la cuenta de donde salió (o a donde entró) la plata; null = «Sin
--      movimiento», se pagó por otra vía.
--    - Si la cuenta es de otra moneda, `p_paid_amount` es lo entregado en esa moneda y
--      `p_amount` su equivalencia en la de la deuda (ADR 0019). Sin cuenta, el pago es en la
--      moneda de la deuda.
--    El movimiento es un gasto en «pago de deudas» si la debías y un ingreso en «cobro de
--    deudas» si te la debían, con el concepto «deuda con <persona>». Pago y movimiento se
--    guardan juntos: si un trigger rechaza el pago, no queda ninguno.
create function pay_debt(
  p_debt_id uuid,
  p_amount numeric default null,
  p_account_id uuid default null,
  p_paid_amount numeric default null
) returns table (
  payment_id uuid,
  transaction_id uuid,
  remaining numeric,
  status text,
  rate_stale boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select public.app_user_id());
  v_debt record;
  v_amount numeric := round(p_amount, 6);
  v_paid_amount numeric := round(p_paid_amount, 6);
  v_account public.accounts%rowtype;
  v_moved_amount numeric;
  v_category_id uuid;
  v_rate record;
  v_stale boolean := false;
  v_tx uuid;
  v_payment uuid;
  v_after record;
begin
  if v_user is null then
    raise exception 'not_linked' using errcode = '28000';
  end if;

  -- Se bloquea la deuda para que dos pagos a la vez no la paguen dos veces.
  perform 1 from public.debts d
  where d.id = p_debt_id and d.user_id = v_user and d.cancelled_at is null
  for update;
  if not found then
    raise exception 'debt_not_found' using errcode = 'P0002';
  end if;
  select * into v_debt from public.debt_balances b where b.debt_id = p_debt_id;
  if v_debt.remaining <= 0 then
    raise exception 'debt_settled' using errcode = '22023';
  end if;

  v_amount := coalesce(v_amount, v_debt.remaining);
  if v_amount <= 0 or v_amount >= 1e14 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if v_amount > v_debt.remaining then
    raise exception 'payment_exceeds_remaining' using errcode = 'P0001',
      detail = format('pendiente %s, pago %s', v_debt.remaining, v_amount);
  end if;

  if p_account_id is null then
    if v_paid_amount is not null then
      raise exception 'invalid_paid_amount' using errcode = '22023';
    end if;
  else
    select * into v_account from public.accounts a
    where a.id = p_account_id and a.user_id = v_user and not a.archived;
    if not found then
      raise exception 'account_not_found' using errcode = 'P0002';
    end if;
    if v_account.currency = v_debt.currency then
      -- En la misma moneda lo entregado es lo que baja la deuda.
      if v_paid_amount is not null and v_paid_amount <> v_amount then
        raise exception 'invalid_paid_amount' using errcode = '22023';
      end if;
      v_paid_amount := null;
      v_moved_amount := v_amount;
    else
      if v_paid_amount is null or v_paid_amount <= 0 or v_paid_amount >= 1e14 then
        raise exception 'invalid_paid_amount' using errcode = '22023';
      end if;
      v_moved_amount := v_paid_amount;
    end if;

    select c.id into v_category_id from public.categories c
    where c.user_id is null
      and c.name = case v_debt.direction when 'i_owe' then 'pago de deudas'
                                         else 'cobro de deudas' end;
    select * into v_rate from public.current_rate(v_user, v_account.currency);
    if not found then
      raise exception 'rate_unavailable' using errcode = 'P0002';
    end if;
    v_stale := coalesce(v_rate.fetched_at < now() - interval '6 hours', false);

    insert into public.transactions (
      user_id, account_id, currency, kind, amount, category_id, description,
      usd_per_unit, rate_source, amount_usd
    ) values (
      v_user, v_account.id, v_account.currency,
      case v_debt.direction when 'i_owe' then 'expense' else 'income' end,
      v_moved_amount, v_category_id, left('deuda con ' || v_debt.counterparty, 200),
      v_rate.usd_per_unit, v_rate.rate_source, round(v_moved_amount * v_rate.usd_per_unit, 6)
    )
    returning transactions.id into v_tx;
  end if;

  insert into public.debt_payments (
    user_id, debt_id, currency, amount, paid_currency, paid_amount, transaction_id
  ) values (
    v_user, p_debt_id, v_debt.currency, v_amount,
    case when v_paid_amount is not null then v_account.currency end, v_paid_amount, v_tx
  )
  returning debt_payments.id into v_payment;

  select b.remaining, b.status into v_after from public.debt_balances b
  where b.debt_id = p_debt_id;
  return query select v_payment, v_tx, v_after.remaining, v_after.status, v_stale;
end;
$$;
revoke execute on function pay_debt(uuid, numeric, uuid, numeric) from public, anon;
grant execute on function pay_debt(uuid, numeric, uuid, numeric) to authenticated;

-- 4. Borrar lo anotado por error, con las reglas del Deshacer del bot:
--    - 'transaction' y 'exchange': borrado lógico. El movimiento de un pago de deuda no se
--      borra solo (la deuda quedaría pagada sin que saliera la plata): se borra el pago.
--    - 'debt_payment': borra el pago y su movimiento, juntos.
--    - 'debt': la anula, solo si no tiene pagos vigentes; con pagos se borran primero ellos.
--    Devuelve 1 si borró y 0 si ya estaba borrado; lo que no existe o es de otro es un error.
create function delete_entry(p_kind text, p_id uuid) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select public.app_user_id());
  v_deleted_at timestamptz;
  v_tx uuid;
begin
  if v_user is null then
    raise exception 'not_linked' using errcode = '28000';
  end if;

  if p_kind = 'transaction' then
    select t.deleted_at into v_deleted_at from public.transactions t
    where t.id = p_id and t.user_id = v_user
    for update;
    if not found then
      raise exception 'entry_not_found' using errcode = 'P0002';
    end if;
    if v_deleted_at is not null then
      return 0;
    end if;
    if exists (
      select 1 from public.debt_payments p
      where p.transaction_id = p_id and p.deleted_at is null
    ) then
      raise exception 'debt_linked' using errcode = '22023';
    end if;
    update public.transactions set deleted_at = now() where id = p_id;
    return 1;

  elsif p_kind = 'exchange' then
    select e.deleted_at into v_deleted_at from public.exchanges e
    where e.id = p_id and e.user_id = v_user
    for update;
    if not found then
      raise exception 'entry_not_found' using errcode = 'P0002';
    end if;
    if v_deleted_at is not null then
      return 0;
    end if;
    update public.exchanges set deleted_at = now() where id = p_id;
    return 1;

  elsif p_kind = 'debt_payment' then
    select p.deleted_at, p.transaction_id into v_deleted_at, v_tx from public.debt_payments p
    where p.id = p_id and p.user_id = v_user
    for update;
    if not found then
      raise exception 'entry_not_found' using errcode = 'P0002';
    end if;
    if v_deleted_at is not null then
      return 0;
    end if;
    update public.debt_payments set deleted_at = now() where id = p_id;
    if v_tx is not null then
      update public.transactions set deleted_at = now()
      where id = v_tx and user_id = v_user and deleted_at is null;
    end if;
    return 1;

  elsif p_kind = 'debt' then
    select d.cancelled_at into v_deleted_at from public.debts d
    where d.id = p_id and d.user_id = v_user
    for update;
    if not found then
      raise exception 'entry_not_found' using errcode = 'P0002';
    end if;
    if v_deleted_at is not null then
      return 0;
    end if;
    if exists (
      select 1 from public.debt_payments p where p.debt_id = p_id and p.deleted_at is null
    ) then
      raise exception 'debt_has_payments' using errcode = '22023';
    end if;
    update public.debts set cancelled_at = now() where id = p_id;
    return 1;
  end if;

  raise exception 'invalid_entry' using errcode = '22023';
end;
$$;
revoke execute on function delete_entry(text, uuid) from public, anon;
grant execute on function delete_entry(text, uuid) to authenticated;
