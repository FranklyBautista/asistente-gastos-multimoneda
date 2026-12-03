-- Saldo de la moneda antes y después de un movimiento, para el detalle en la app y la web:
-- «Saldo en Bs: 12.500,00 → 11.000,00».
--
-- Es el saldo de la moneda, no el de la cuenta: suma las cuentas de esa moneda que se ven en
-- Inicio (sin las archivadas, como account_balances_usd), más la del movimiento aunque esté
-- archivada. La regla es la de account_balances (migración init_schema): saldo inicial más
-- ingresos, menos gastos, más lo recibido en cambios y menos lo entregado.
--
-- «Antes» suma todo lo vigente que ocurrió antes del movimiento, ordenado por occurred_at;
-- los empates (varios movimientos de un mismo mensaje del bot) se resuelven por created_at y
-- luego por id, así el orden es siempre el mismo. Los cambios no tienen created_at: cuentan
-- con su occurred_at. «Después» es «antes» más el propio movimiento. Si después se anotó algo
-- con una fecha anterior, el saldo de antes cambia: es el saldo según lo anotado hoy.
--
-- security invoker: lee bajo la RLS de la sesión, así que solo ve los datos de su dueño. Un
-- movimiento borrado, inexistente o ajeno no devuelve filas.
create function balance_around_transaction(p_id uuid)
returns table (currency text, balance_before numeric, balance_after numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with tx as (
    select t.id, t.user_id, t.account_id, t.currency, t.occurred_at, t.created_at,
           case t.kind when 'income' then t.amount else -t.amount end as delta
    from public.transactions t
    where t.id = p_id and t.deleted_at is null
  ),
  accts as (
    select a.id, a.opening_balance
    from public.accounts a
    join tx on a.user_id = tx.user_id and a.currency = tx.currency
    where not a.archived or a.id = tx.account_id
  ),
  moves as (
    select m.occurred_at, m.created_at, m.id,
           case m.kind when 'income' then m.amount else -m.amount end as delta
    from public.transactions m
    join accts on accts.id = m.account_id
    where m.deleted_at is null
    union all
    select e.occurred_at, e.occurred_at, e.id, e.to_amount
    from public.exchanges e
    join accts on accts.id = e.to_account_id
    where e.deleted_at is null
    union all
    select e.occurred_at, e.occurred_at, e.id, -e.from_amount
    from public.exchanges e
    join accts on accts.id = e.from_account_id
    where e.deleted_at is null
  ),
  opening as (
    select coalesce(sum(accts.opening_balance), 0) as total from accts
  ),
  earlier as (
    select coalesce(sum(m.delta), 0) as total
    from moves m, tx
    where (m.occurred_at, m.created_at, m.id) < (tx.occurred_at, tx.created_at, tx.id)
  )
  select tx.currency,
         opening.total + earlier.total,
         opening.total + earlier.total + tx.delta
  from tx, opening, earlier
$$;
revoke execute on function balance_around_transaction(uuid) from public, anon;
grant execute on function balance_around_transaction(uuid) to authenticated;
