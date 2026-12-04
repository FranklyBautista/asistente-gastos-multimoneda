-- Fase 15: borrar la cuenta desde la app y la web, y la cuenta demo de /descargar.
--
-- 1. La cuenta demo. Su contraseña está publicada en /descargar para que cualquiera pruebe
--    la app sin Telegram, y supabase/demo/reset.sql la resiembra cada hora (workflow demo).
--    La marca sirve para que un visitante no pueda borrarla.
alter table users add column is_demo boolean not null default false;

-- 2. Borrar la cuenta. Quita al usuario del bot con todo lo suyo (cuentas, movimientos,
--    cambios, deudas, topes, correcciones y resúmenes caen en cascada desde users) y la
--    cuenta de Supabase Auth con sus sesiones. Una cuenta web sin vincular solo tiene lo
--    segundo. security definer: authenticated no puede borrar en users ni en auth.users.
--    Si la persona vuelve a escribirle al bot, empieza de cero con /start.
create function delete_my_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth uuid := (select auth.uid());
  v_user public.users%rowtype;
begin
  if v_auth is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_user from public.users u where u.auth_user_id = v_auth for update;
  if found then
    if v_user.is_demo then
      raise exception 'demo_account' using errcode = '42501';
    end if;
    delete from public.users where id = v_user.id;
  end if;

  delete from auth.users where id = v_auth;
end;
$$;
revoke execute on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
