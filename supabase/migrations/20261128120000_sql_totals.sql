-- Mejoras de la auditoría del 2026-11-28: la web y la app usan la misma tasa del bolívar que
-- el bot, y los totales de deudas y el promedio de cambios se calculan en la base en vez de
-- sobre listas cortadas (500 deudas, 200 cambios).
-- Todo son vistas `security invoker`: pasan por la RLS de la sesión (ADR 0012).

-- 1. Saldos en USD con la misma tasa del Bs que el bot (gastos.services.rates.for_user): la
--    fuente del usuario si está fresca (menos de 6 horas); si no, la primera fresca entre
--    paralelo, BCV y P2P; si ninguna lo está, la primera que exista en ese orden, aunque sea
--    vieja. `rate_replaced` dice qué fuente del usuario se reemplazó, para avisarle como el
--    bot. Las columnas nuevas van al final para poder usar `create or replace`.
create or replace view account_balances_usd with (security_invoker = true) as
select
  b.account_id,
  b.name,
  b.currency,
  b.balance,
  case when b.currency = 'USD' then 'pivot' else r.source end as rate_source,
  case when b.currency = 'USD' then 1::numeric else r.usd_per_unit end as usd_per_unit,
  r.fetched_at as rate_fetched_at,
  coalesce(r.fetched_at < now() - interval '6 hours', false) as rate_stale,
  round(b.balance * case when b.currency = 'USD' then 1 else r.usd_per_unit end, 6)
    as balance_usd,
  case when b.currency = 'VES' and r.source <> u.ves_rate_source then u.ves_rate_source end
    as rate_replaced
from account_balances b
join accounts a on a.id = b.account_id and not a.archived  -- igual que el bot (reports.py)
join users u on u.id = b.user_id
cross join lateral (
  select case b.currency
           when 'VES' then array[u.ves_rate_source, 'parallel', 'bcv', 'p2p']
           when 'COP' then array['fx']
           else array['coingecko'] end as sources
) c
left join lateral (
  select l.source, l.usd_per_unit, l.fetched_at
  from latest_rates l
  where l.currency = b.currency and l.source = any (c.sources)
  order by l.fetched_at >= now() - interval '6 hours' desc,
           array_position(c.sources, l.source)
  limit 1
) r on b.currency <> 'USD';

-- 2. Lo pendiente de las deudas por dirección, moneda y persona: pocas filas, que la web y la
--    app filtran y suman como hoy, pero sobre todas las deudas y no sobre las últimas 500.
create view debt_pending_totals with (security_invoker = true) as
select
  d.user_id,
  d.direction,
  d.currency,
  d.counterparty_key,
  sum(d.remaining) as remaining,
  count(*)::int as debts
from debt_balances d
where d.status <> 'settled'
group by d.user_id, d.direction, d.currency, d.counterparty_key;

-- 3. Promedio de la diferencia contra la tasa de referencia sobre todos los cambios (los que
--    no tienen referencia no cuentan), con la misma cuenta que exchange_history.
create view exchange_stats with (security_invoker = true) as
select
  e.user_id,
  count(*)::int as exchanges,
  count(e.reference_rate)::int as compared,
  round(avg((e.effective_rate / nullif(e.reference_rate, 0) - 1) * 100), 2)
    as avg_difference_pct
from exchanges e
where e.deleted_at is null
group by e.user_id;

grant select on debt_pending_totals, exchange_stats to authenticated;
