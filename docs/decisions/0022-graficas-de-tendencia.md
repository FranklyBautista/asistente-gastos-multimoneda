# 0022. Gráficas de tendencia y rango de fechas

- **Estado:** aceptada
- **Fecha:** 2026-12-05
- **Completa:** [0014. Panel web](0014-panel-web.md), [0018. App móvil](0018-app-movil.md)

## Contexto

Las gráficas de la Fase 10 responden «¿cuánto llevo?»: gasto por categoría en 7, 30 o 90 días, gasto por semana y poder del bolívar. No responden cómo cambias con el tiempo. La Fase 16 (planificada el 2026-12-02) agrega cuatro gráficas y un rango de fechas a elección:

- líneas de ingresos y gastos por mes;
- barras apiladas de gasto mensual por categoría;
- barras agrupadas que comparan un periodo con otro;
- un calendario de calor para ver qué días se gasta más.

## Decisión

- **Las sumas en la base, el armado en el cliente.** Dos funciones nuevas en la migración `20261204140000_trend_charts`, ambas `security invoker` con la RLS por dueño:
  - `daily_totals(p_from, p_to)`: ingresos, gastos y cantidad de gastos de cada día local, con ceros en los días vacíos;
  - `spending_by_month_category(p_from, p_to)`: gasto por mes local y categoría.

  Con los días, el cliente arma meses, semanas y el calendario. Se descartó un `monthly_totals` aparte: daría lo mismo que agrupar como mucho 731 filas.
- **El mismo criterio que las gráficas de antes:** USD al momento de cada movimiento (ADR 0002), sin borrados; «pago/cobro de deudas» cuenta como gasto e ingreso; los cambios entre monedas no cuentan.
- **Rango de hasta 24 meses.** Las dos funciones rechazan un rango invertido o de más de 731 días con `invalid_range`. El cliente aplica las mismas reglas con `validateRange`, sin fechas futuras, y recorta el inicio al primer movimiento.
- **La comparación es «a la misma altura».** Si el rango empieza un día 1, se compara con los mismos días de los meses anteriores: del 1 al 4 de diciembre contra el 1 al 4 de noviembre. Si no, con la misma cantidad de días justo antes. «Mismo periodo del año pasado» usa las mismas fechas un año antes, y el 29 de febrero pasa al 28. Reutiliza `spending_by_category`.
- **Por mes solo con dos meses completos.** Si el rango no cubre al menos dos meses enteros, la tendencia va por semana. Los periodos a medias se dibujan como puntos huecos fuera de la línea: así el mes en curso no parece una caída.
- **Colores validados, nunca reciclados.** Las categorías usan 5 tonos en orden fijo, validados sobre la superficie `#181a20` con el validador de la skill `dataviz`. Desde la sexta categoría van juntas en «otras categorías» (no «otras», que se confundiría con la categoría «otros»). Los gastos van punteados, así ingresos y gastos no se distinguen solo por verde y rojo. El calendario usa una escala de un solo azul.
- **Un solo `trends.ts`.** Los cálculos de rangos, comparación, tendencia, composición y calendario son una copia exacta en `mobile/src/lib/` y `web/src/lib/`, vigilada por `parity-test.ts`.

## Interfaz

- **App:** Gráficas tiene pestañas (Resumen, Tendencia, Comparar, Calendario) y un rango compartido. Los atajos son Este mes, 3, 6 y 12 meses y Este año; «Personalizado» abre el selector de fecha nativo de Android (`@react-native-community/datetimepicker`). Cada consulta se pide solo en su pestaña.
- **Web:** las mismas pestañas en `/graficas`, con todo en la URL (`?vista=&rango=&desde=&hasta=&comparar=`), así se puede recargar y compartir. «Personalizado» es un formulario GET con dos campos de fecha.
- Cada gráfica conserva su tabla «Ver datos», y el lienzo va oculto a los lectores de pantalla. Los días del calendario son botones que dicen cuánto se gastó.

## Consecuencias

- El gasto por categoría del Resumen deja los chips de 7, 30 y 90 días y usa el rango; por defecto, «Este mes».
- Pruebas:
  - pgTAP `170`, con 16 casos: relleno de ceros, corte por zona horaria, RLS, borrados, meses parciales, rangos inválidos y `anon`;
  - Jest de `trends.ts`;
  - Playwright `graficas.spec.ts`;
  - `mobile/e2e/graficas.mjs`, que siembra 13 meses para revisar a mano en el emulador.
- La migración tiene que estar en la nube antes del merge. Si no, las pestañas nuevas fallan con «función no encontrada».
