# Web del asistente de gastos

Next.js 16 (App Router, Cache Components) con Tailwind, Recharts y Supabase Auth. La persona crea su cuenta con correo y contraseña y la vincula con Telegram usando el código de `/vincular`. Después tiene un panel con estas secciones:

| Ruta                      | Qué muestra                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                       | Saldo de cada cuenta, consolidado en USD y tasas usadas (con aviso si están viejas)                                                                                 |
| `/movimientos`            | Lista paginada con filtros por moneda, tipo, categoría y fechas (formulario GET)                                                                                    |
| `/movimientos/editar?id=` | Edición de tipo, monto, cuenta y categoría mediante la RPC `edit_transaction`                                                                                       |
| `/graficas`               | Pestañas con rango de fechas en la URL: resumen, tendencia por mes, comparación y calendario de calor ([ADR 0022](../docs/decisions/0022-graficas-de-tendencia.md)) |
| `/cambios`                | Historial de cambios con tasa efectiva, tasa de referencia y diferencia en %, y «Borrar» en cada uno                                                                |
| `/deudas`                 | Deudas pendientes y liquidadas con filtros por tipo, moneda y persona                                                                                               |
| `/deudas/detalle?id=`     | Pagar o cobrar una deuda, sus pagos con «Borrar» y «Anular deuda» si no tiene pagos                                                                                 |
| `/nuevo`, `/nuevo/[tipo]` | Registro manual (el «+» de la barra): gasto, ingreso, cambio o deuda, con aviso de tasa vieja ([ADR 0021](../docs/decisions/0021-registro-manual.md))               |

`login`, `registro` y `vincular` están en el grupo de rutas `(cuenta)`; el panel, en `(panel)`.

## Desarrollo

```powershell
.\tasks.ps1 db-up                                  # Supabase local
.\tasks.ps1 web-setup                              # npm install
Copy-Item web\.env.example web\.env.local          # pega PUBLISHABLE_KEY de `supabase status`
.\tasks.ps1 web                                    # http://localhost:3000
```

Para probar la vinculación en local, el bot debe apuntar a la misma base de datos (`.\tasks.ps1 run`). Con `WEB_URL=http://localhost:3000` en `bot\.env`, `/vincular` muestra el enlace.

## Producción

Publicada en <https://asistente-gastos-multimoneda.vercel.app>. El paso a paso está en [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md#5-web-en-vercel).

## Calidad

- `.\tasks.ps1 web-check`: ESLint, Prettier, tipos y build.
- `.\tasks.ps1 e2e`: Playwright contra Supabase local. Cubre estos flujos:
  - `vincular.spec.ts`: registro → vinculación → saldos.
  - `panel.spec.ts`: saldos → filtros → edición → gráficas → cambios. Espera una base sin tasas propias: con tasas sembradas a mano (por ejemplo, tras restaurar un respaldo) falla la variación del bolívar.
  - `deudas.spec.ts` y `habitos.spec.ts`: deudas con filtros, colchón y topes.
  - `registro.spec.ts`: gasto, cambio y deuda a mano; pagar, borrar el pago, anular y borrar lo anotado.
  - `graficas.spec.ts`: tendencia, comparación a la misma altura, calendario y rango personalizado.
  - La primera vez hay que correr `npx playwright install chromium` dentro de `web\`.
- Tipos de la base: después de cada migración, `supabase gen types typescript --local --schema public > web\src\lib\supabase\database.types.ts`.

## Seguridad (ADR 0012 y 0014)

- **Llave:** la web solo tiene la llave publicable. Lo que lee pasa por la RLS de la sesión: cada persona ve únicamente sus datos.
- **Lecturas del panel:** son vistas y funciones `security invoker` (`account_balances_usd`, `list_transactions`, `spending_by_*`, `bolivar_rates`, `exchange_history`). Los cálculos con dinero se hacen en Postgres con `numeric`.
- **Escrituras:** la web no escribe tablas.
  - Vincular es `redeem_link_code`.
  - Editar es `edit_transaction`, que valida al dueño, recalcula el snapshot en USD y guarda la corrección.
  - Anotar y borrar son `create_transaction`, `create_exchange`, `create_debt`, `pay_debt` y `delete_entry`, con las reglas y la tasa del bot (ADR 0021).
- **Contraseña:** mínimo 8 caracteres. La web lo comprueba en `src/app/actions.ts` antes de llamar a Supabase, y Supabase lo vuelve a exigir: en local con `minimum_password_length` de `supabase/config.toml`, y en la nube con **Minimum password length** en el dashboard. Los tres valores (y el de la app móvil) tienen que coincidir.
- **Sesión:** se valida con `getClaims()` en el servidor, nunca con `getSession()`. `src/proxy.ts` refresca la sesión y redirige; la autorización real la hace la base de datos.
- **Caché:** nada con datos personales se cachea (`use cache`). Las lecturas llaman a `connection()` y corren en cada petición.
