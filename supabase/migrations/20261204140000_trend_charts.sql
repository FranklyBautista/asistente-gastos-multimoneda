-- Fase 16: gráficas de tendencia, composición y calendario sobre un rango de fechas elegido.
--
-- Mismo criterio que spending_by_category y period_totals: el snapshot en USD de cada
-- movimiento (ADR 0002), sin los borrados, con «pago/cobro de deudas» como gasto e ingreso y
-- sin los cambios entre monedas. Los días son los de la zona del usuario.
--
-- 1. daily_totals: ingresos y gastos de cada día del rango, con ceros en los días sin
--    movimientos. La app arma con esto los meses (líneas), las semanas y el calendario de calor.
-- 2. spending_by_month_category: gasto por mes y categoría (barras apiladas). El primer y el
--    último mes se cortan en los bordes del rango.
--
-- Las dos rechazan un rango invertido o de más de 731 días (24 meses) con 'invalid_range'.
-- La comparación entre periodos reutiliza spending_by_category y no necesita nada nuevo.

create function daily_totals(p_from date, p_to date)
returns table (day date, income_usd numeric, expenses_usd numeric, expenses_count bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz text := coalesce(
    (select u.timezone from public.users u where u.id = (select public.app_user_id())),
    'America/Caracas'
  );
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 730 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  return query
  with tx as (
    select (t.occurred_at at time zone v_tz)::date as local_day, t.kind, t.amount_usd
    from public.transactions t
    where t.deleted_at is null
      and t.occurred_at >= public.local_day_start(p_from)
      and t.occurred_at < public.local_day_start(p_to + 1)
  )
  select d::date,
         coalesce(sum(tx.amount_usd) filter (where tx.kind = 'income'), 0),
         coalesce(sum(tx.amount_usd) filter (where tx.kind = 'expense'), 0),
         count(tx.kind) filter (where tx.kind = 'expense')
  from generate_series(p_from, p_to, interval '1 day') d
  left join tx on tx.local_day = d::date
  group by d
  order by d;
end;
$$;

create function spending_by_month_category(p_from date, p_to date)
returns table (month date, category text, total_usd numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz text := coalesce(
    (select u.timezone from public.users u where u.id = (select public.app_user_id())),
    'America/Caracas'
  );
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 730 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  return query
  select date_trunc('month', t.occurred_at at time zone v_tz)::date,
         coalesce(c.name, 'sin categoría'),
         sum(t.amount_usd)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.deleted_at is null
    and t.kind = 'expense'
    and t.occurred_at >= public.local_day_start(p_from)
    and t.occurred_at < public.local_day_start(p_to + 1)
  group by 1, 2
  order by 1, 3 desc;
end;
$$;

-- Solo sesiones iniciadas; anon no ejecuta nada (ADR 0012).
revoke execute on function daily_totals(date, date), spending_by_month_category(date, date)
  from public, anon;
grant execute on function daily_totals(date, date), spending_by_month_category(date, date)
  to authenticated;
