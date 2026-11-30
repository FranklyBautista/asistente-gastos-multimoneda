-- Pagar una deuda con otra moneda (ADR 0019): «abonados 20 USDT a la deuda de Miguel,
-- equivalente a 20 USD».
--
-- amount y currency siguen siendo lo que se descuenta de la deuda, en su moneda: la FK
-- compuesta, el trigger debt_payments_check, debt_balances y debt_pending_totals no cambian.
-- paid_currency y paid_amount guardan lo que se entregó de verdad cuando fue en otra moneda;
-- null = se pagó en la moneda de la deuda, como hasta ahora.

alter table debt_payments
  add column paid_currency text check (paid_currency in ('VES', 'COP', 'USD', 'USDT')),
  add column paid_amount numeric(20, 6) check (paid_amount > 0),
  add constraint debt_payments_paid_pair
    check ((paid_currency is null) = (paid_amount is null)),
  -- Una sola forma de decir «en la misma moneda»: con null, no repitiéndola.
  add constraint debt_payments_paid_other_currency check (paid_currency <> currency);

comment on column debt_payments.amount is
  'Lo que se descuenta de la deuda, en la moneda de la deuda.';
comment on column debt_payments.paid_amount is
  'Lo que se entregó, si fue en otra moneda (paid_currency); null = en la de la deuda.';

-- El gasto o ingreso enlazado mueve exactamente lo que se entregó: misma moneda, mismo monto y
-- mismo dueño. Ahora que pago y movimiento pueden ir en monedas distintas, la base lo
-- comprueba en vez de confiar en el bot. Solo al insertar: el bot nunca cambia esos campos, y
-- así el «on delete set null» de transaction_id no dispara la validación.
create function check_debt_payment_movement() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tx public.transactions%rowtype;
begin
  if new.transaction_id is null then
    return new;
  end if;
  select * into v_tx from public.transactions
  where id = new.transaction_id and user_id = new.user_id;
  if not found
     or v_tx.currency <> coalesce(new.paid_currency, new.currency)
     or v_tx.amount <> coalesce(new.paid_amount, new.amount) then
    raise exception 'payment_movement_mismatch'
      using errcode = 'P0001',
            detail = format('movimiento %s %s, pago %s %s',
                            v_tx.amount, v_tx.currency,
                            coalesce(new.paid_amount, new.amount),
                            coalesce(new.paid_currency, new.currency));
  end if;
  return new;
end;
$$;

create trigger debt_payments_movement_check
  before insert on debt_payments
  for each row execute function check_debt_payment_movement();
