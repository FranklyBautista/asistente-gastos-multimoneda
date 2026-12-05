/**
 * Cálculos de las gráficas de la Fase 16 (tendencia, composición, comparación y calendario).
 * Las sumas en USD vienen de la base (daily_totals, spending_by_month_category y
 * spending_by_category); aquí solo se arman rangos, meses, semanas y celdas. Los días son
 * cadenas `YYYY-MM-DD` locales del usuario y se operan en UTC para que la zona del teléfono no
 * mueva las fechas.
 */

// ---- Fechas ----

const MS_DAY = 86_400_000;

function toUtc(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  return toDay(new Date(toUtc(day).getTime() + days * MS_DAY));
}

/** Días entre dos fechas (b − a); 0 si son el mismo día. */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / MS_DAY);
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Primer día del mes de `day`. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function monthEnd(day: string): string {
  const d = toUtc(day);
  const last = lastDayOfMonth(d.getUTCFullYear(), d.getUTCMonth());
  return `${day.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

/**
 * Mueve una fecha `months` meses. Si el día no existe en el mes de llegada (31 → abril,
 * 29 de febrero → año no bisiesto) se queda en el último día; si `day` era fin de mes, el
 * resultado también lo es.
 */
export function addMonths(day: string, months: number): string {
  const d = toUtc(day);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const last = lastDayOfMonth(year, month);
  const wasEnd = day === monthEnd(day);
  const date = wasEnd ? last : Math.min(d.getUTCDate(), last);
  return toDay(new Date(Date.UTC(year, month, date)));
}

/** Meses de calendario que toca el rango, contando el primero y el último. */
export function monthSpan(from: string, to: string): number {
  const a = toUtc(from);
  const b = toUtc(to);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() + 1;
}

// ---- Rango de fechas ----

export type Range = { from: string; to: string };

export const RANGE_PRESETS = {
  mes: "Este mes",
  "3m": "3 meses",
  "6m": "6 meses",
  "12m": "12 meses",
  anio: "Este año",
} as const;
export type RangePreset = keyof typeof RANGE_PRESETS;

/** Hasta 24 meses: el mismo tope de 731 días que daily_totals en la base. */
export const MAX_RANGE_DAYS = 731;

/**
 * Un atajo convertido en fechas, siempre hasta hoy. «3 meses» son el mes en curso y los dos
 * anteriores completos, para que las barras por mes no empiecen a medias.
 */
export function presetRange(preset: RangePreset, today: string): Range {
  switch (preset) {
    case "mes":
      return { from: monthStart(today), to: today };
    case "3m":
      return { from: addMonths(monthStart(today), -2), to: today };
    case "6m":
      return { from: addMonths(monthStart(today), -5), to: today };
    case "12m":
      return { from: addMonths(monthStart(today), -11), to: today };
    case "anio":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

export type RangeCheck = { ok: true; range: Range } | { ok: false; error: string };

/**
 * Revisa un rango elegido a mano. Si empieza antes del primer movimiento se recorta a ese día,
 * así las gráficas no muestran meses vacíos de antes de empezar a anotar.
 */
export function validateRange(
  from: string,
  to: string,
  today: string,
  firstDay: string | null,
): RangeCheck {
  if (from > to) return { ok: false, error: "La fecha inicial debe ser anterior a la final." };
  if (to > today) return { ok: false, error: "La fecha final no puede ser futura." };
  if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) {
    return { ok: false, error: "El rango puede ser de hasta 24 meses." };
  }
  const start = firstDay && firstDay > from && firstDay <= to ? firstDay : from;
  return { ok: true, range: { from: start, to } };
}

// ---- Comparación ----

export const COMPARE_MODES = {
  anterior: "Periodo anterior",
  anio: "Mismo periodo del año pasado",
} as const;
export type CompareMode = keyof typeof COMPARE_MODES;

/**
 * El periodo contra el que se compara, «a la misma altura».
 * - Año pasado: las mismas fechas un año antes (el 29 de febrero pasa al 28).
 * - Periodo anterior: si el rango empieza el día 1, los mismos días de los meses de antes
 *   (del 1 al 4 de diciembre → del 1 al 4 de noviembre); si no, la misma cantidad de días
 *   justo antes.
 */
export function comparisonRange(range: Range, mode: CompareMode): Range {
  if (mode === "anio") return { from: addMonths(range.from, -12), to: addMonths(range.to, -12) };
  if (range.from === monthStart(range.from)) {
    const months = monthSpan(range.from, range.to);
    return { from: addMonths(range.from, -months), to: addMonths(range.to, -months) };
  }
  const length = daysBetween(range.from, range.to) + 1;
  const to = addDays(range.from, -1);
  return { from: addDays(to, -(length - 1)), to };
}

/** Variación en % de `current` frente a `previous`; null si antes no hubo nada. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export type ComparisonRow = { category: string; current: number; previous: number };

/**
 * Une el gasto por categoría de los dos periodos: las `limit` categorías con más gasto en el
 * periodo actual (o en el anterior, si en el actual no hay) y el resto sumado en «otras».
 */
export function comparisonRows(
  current: { category: string; totalUsd: number }[],
  previous: { category: string; totalUsd: number }[],
  limit = 5,
): ComparisonRow[] {
  const map = new Map<string, ComparisonRow>();
  for (const c of current)
    map.set(c.category, { category: c.category, current: c.totalUsd, previous: 0 });
  for (const p of previous) {
    const row = map.get(p.category) ?? { category: p.category, current: 0, previous: 0 };
    row.previous = p.totalUsd;
    map.set(p.category, row);
  }
  const rows = [...map.values()].sort((a, b) => b.current - a.current || b.previous - a.previous);
  if (rows.length <= limit + 1) return rows;
  const rest = rows.slice(limit);
  return [
    ...rows.slice(0, limit),
    {
      category: OTHER,
      current: rest.reduce((s, r) => s + r.current, 0),
      previous: rest.reduce((s, r) => s + r.previous, 0),
    },
  ];
}

// ---- Tendencia por mes o semana ----

export type DayRow = { day: string; incomeUsd: number; expensesUsd: number };

export type TrendPoint = {
  /** Primer día del mes o lunes de la semana. */
  start: string;
  incomeUsd: number;
  expensesUsd: number;
  /** El rango corta este mes o esta semana: no está completo. */
  partial: boolean;
};

export type Trend = { unit: "month" | "week"; points: TrendPoint[] };

/** Lunes de la semana de `day` (semanas de lunes a domingo, como spending_by_week). */
export function weekStart(day: string): string {
  const weekday = (toUtc(day).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

/** Meses que entran enteros en el rango. */
export function completeMonths(range: Range): number {
  return rangeMonths(range).filter((m) => m >= range.from && monthEnd(m) <= range.to).length;
}

/**
 * Suma los días por mes si el rango cubre al menos dos meses completos; si no, por semana,
 * para que la línea tenga trazo (los periodos a medias van sueltos, sin unirse a la línea).
 * Los días deben cubrir el rango completo (daily_totals rellena con ceros).
 */
export function trend(days: DayRow[], range: Range): Trend {
  const unit = completeMonths(range) >= 2 ? "month" : "week";
  const keyOf = unit === "month" ? monthStart : weekStart;
  const points = new Map<string, TrendPoint>();
  for (const d of days) {
    const start = keyOf(d.day);
    const point = points.get(start) ?? { start, incomeUsd: 0, expensesUsd: 0, partial: false };
    point.incomeUsd += d.incomeUsd;
    point.expensesUsd += d.expensesUsd;
    points.set(start, point);
  }
  for (const p of points.values()) {
    const end = unit === "month" ? monthEnd(p.start) : addDays(p.start, 6);
    p.partial = p.start < range.from || end > range.to;
  }
  return { unit, points: [...points.values()].sort((a, b) => a.start.localeCompare(b.start)) };
}

// ---- Composición por categoría ----

export const OTHER = "otras categorías";

export type CategoryStack = {
  /** Categorías en orden fijo (más gasto primero) y «otras» al final si hace falta. */
  categories: string[];
  months: { month: string; values: number[]; total: number }[];
};

/**
 * Las `limit` categorías con más gasto en todo el rango y el resto en «otras». El orden se
 * calcula sobre el rango completo, así cada categoría conserva su color de un mes a otro.
 */
export function categoryStack(
  rows: { month: string; category: string; totalUsd: number }[],
  range: Range,
  limit = 5,
): CategoryStack {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.category, (totals.get(r.category) ?? 0) + r.totalUsd);
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  // Nunca más colores que la paleta: desde la sexta categoría van juntas en «otras».
  const top = ranked.slice(0, limit);
  const categories = top.length < ranked.length ? [...top, OTHER] : top;
  const index = new Map(categories.map((c, i) => [c, i]));

  const months: CategoryStack["months"] = [];
  for (let m = monthStart(range.from); m <= range.to; m = addMonths(m, 1)) {
    months.push({ month: m, values: categories.map(() => 0), total: 0 });
  }
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const r of rows) {
    const month = byMonth.get(r.month);
    if (!month) continue;
    const i = index.get(r.category) ?? index.get(OTHER)!;
    month.values[i] += r.totalUsd;
    month.total += r.totalUsd;
  }
  return { categories, months };
}

// ---- Calendario de calor ----

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;
export const WEEKDAY_NAMES = [
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
  "domingo",
] as const;

/** 0 = lunes … 6 = domingo. */
export function weekdayIndex(day: string): number {
  return (toUtc(day).getUTCDay() + 6) % 7;
}

export type CalendarCell = { day: string; inRange: boolean } | null;

/**
 * Semanas del mes de lunes a domingo: cada fila son 7 celdas, con null antes del día 1 y
 * después del último. `inRange` marca los días que entran en el rango elegido.
 */
export function calendarWeeks(month: string, range: Range): CalendarCell[][] {
  const first = monthStart(month);
  const last = monthEnd(month);
  const weeks: CalendarCell[][] = [];
  let week: CalendarCell[] = Array.from({ length: weekdayIndex(first) }, () => null);
  for (let d = first; d <= last; d = addDays(d, 1)) {
    week.push({ day: d, inRange: d >= range.from && d <= range.to });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0)
    weeks.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
  return weeks;
}

/** Meses que se pueden recorrer en el calendario: los que toca el rango. */
export function rangeMonths(range: Range): string[] {
  const months: string[] = [];
  for (let m = monthStart(range.from); m <= range.to; m = addMonths(m, 1)) months.push(m);
  return months;
}

/** Nivel de color de 0 a 4: 0 sin gasto y 4 para el día que más gastó en el rango. */
export function heatLevel(value: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as 1 | 2 | 3 | 4;
}

export type WeekdayAverage = { weekday: number; averageUsd: number; days: number };

/**
 * Gasto promedio por día de la semana: lo gastado esos días dividido entre cuántas veces
 * aparece ese día en el rango (no solo los días con gasto), de lunes a domingo.
 */
export function weekdayAverages(days: { day: string; expensesUsd: number }[]): WeekdayAverage[] {
  const sums = WEEKDAYS.map(() => ({ total: 0, days: 0 }));
  for (const d of days) {
    const s = sums[weekdayIndex(d.day)];
    s.total += d.expensesUsd;
    s.days += 1;
  }
  return sums.map((s, weekday) => ({
    weekday,
    averageUsd: s.days > 0 ? s.total / s.days : 0,
    days: s.days,
  }));
}

// ---- Etiquetas ----

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "nov" o, con año, "nov 2026". */
export function monthLabel(month: string, withYear = false): string {
  const name = MONTHS[Number(month.slice(5, 7)) - 1];
  return withYear ? `${name} ${month.slice(0, 4)}` : name;
}

/** "noviembre de 2026", para el título del calendario. */
export function monthTitle(month: string): string {
  return new Intl.DateTimeFormat("es-VE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(toUtc(month));
}

/** "1–4 dic 2026", "28 nov – 4 dic 2026" o "15 dic 2025 – 4 ene 2026". */
export function rangeLabel(range: Range): string {
  const [fy, fm, fd] = range.from.split("-").map(Number);
  const [ty, tm, td] = range.to.split("-").map(Number);
  const end = `${td} ${MONTHS[tm - 1]} ${ty}`;
  if (range.from === range.to) return end;
  if (fy !== ty) return `${fd} ${MONTHS[fm - 1]} ${fy} – ${end}`;
  if (fm !== tm) return `${fd} ${MONTHS[fm - 1]} – ${end}`;
  return `${fd}–${end}`;
}

/** Etiqueta de un punto de la tendencia: "nov", "nov (1–15)" o la semana "3 nov". */
export function trendLabel(point: TrendPoint, unit: Trend["unit"], range: Range): string {
  if (unit === "week") {
    const [, m, d] = point.start.split("-").map(Number);
    return `${d} ${MONTHS[m - 1]}`;
  }
  if (!point.partial) return monthLabel(point.start);
  const from = point.start < range.from ? range.from : point.start;
  const end = monthEnd(point.start);
  const to = end > range.to ? range.to : end;
  return `${monthLabel(point.start)} (${Number(from.slice(8))}–${Number(to.slice(8))})`;
}
