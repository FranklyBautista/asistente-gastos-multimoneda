"use client";

import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { formatUsd } from "@/lib/format";
import {
  calendarWeeks,
  heatLevel,
  monthTitle,
  type Range,
  rangeMonths,
  WEEKDAY_NAMES,
  WEEKDAYS,
  weekdayAverages,
  weekdayIndex,
} from "@/lib/trends";

type DayDetail = { day: string; expensesUsd: number; expensesCount: number };

const HEAT = ["var(--heat-0)", "var(--heat-1)", "var(--heat-2)", "var(--heat-3)", "var(--heat-4)"];

function dayLabel(day: string): string {
  return `${WEEKDAY_NAMES[weekdayIndex(day)]} ${Number(day.slice(8))}`;
}

function gastos(n: number): string {
  return n === 1 ? "1 gasto" : `${n} gastos`;
}

/**
 * Calendario de calor, como en la app (mobile/src/components/trend-charts.tsx): un mes a la vez
 * en semanas de lunes a domingo, el color escalado con el día que más gastó en todo el rango y
 * cada día como botón que dice cuánto se gastó. Debajo, el promedio por día de la semana.
 */
export function SpendingCalendar({ days, range }: { days: DayDetail[]; range: Range }) {
  const months = rangeMonths(range);
  const [index, setIndex] = useState(months.length - 1);
  const [selected, setSelected] = useState<string | null>(null);
  const month = months[Math.min(index, months.length - 1)];
  const byDay = new Map(days.map((d) => [d.day, d]));
  const max = Math.max(...days.map((d) => d.expensesUsd), 0);
  const detail = selected ? byDay.get(selected) : undefined;
  const averages = weekdayAverages(days);
  const maxAverage = Math.max(...averages.map((a) => a.averageUsd), 0);
  const top = averages.reduce((best, a) => (a.averageUsd > best.averageUsd ? a : best));

  function move(step: number) {
    setIndex(index + step);
    setSelected(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <MonthButton label="Mes anterior" disabled={index <= 0} onClick={() => move(-1)}>
          <ChevronLeftIcon className="size-5" />
        </MonthButton>
        <h3 className="text-[15px] font-bold first-letter:uppercase" aria-live="polite">
          {monthTitle(month)}
        </h3>
        <MonthButton
          label="Mes siguiente"
          disabled={index >= months.length - 1}
          onClick={() => move(1)}
        >
          <ChevronRightIcon className="size-5" />
        </MonthButton>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden="true" className="text-center text-xs text-faint">
            {w}
          </span>
        ))}
        {calendarWeeks(month, range)
          .flat()
          .map((cell, i) => {
            if (!cell) return <span key={`vacio-${i}`} aria-hidden="true" />;
            const day = Number(cell.day.slice(8));
            if (!cell.inRange) {
              return (
                <span
                  key={cell.day}
                  aria-hidden="true"
                  className="grid aspect-square place-items-center rounded-lg border border-line text-xs text-faint/60"
                >
                  {day}
                </span>
              );
            }
            const usd = byDay.get(cell.day)?.expensesUsd ?? 0;
            const level = heatLevel(usd, max);
            return (
              <button
                key={cell.day}
                type="button"
                aria-pressed={selected === cell.day}
                aria-label={`${dayLabel(cell.day)}: ${formatUsd(usd)}`}
                onClick={() => setSelected(selected === cell.day ? null : cell.day)}
                className={
                  "grid aspect-square place-items-center rounded-lg text-xs font-semibold sm:text-sm " +
                  (level >= 3 ? "text-on-accent " : "text-foreground ") +
                  (selected === cell.day ? "ring-2 ring-accent" : "")
                }
                style={{ background: HEAT[level] }}
              >
                {day}
              </button>
            );
          })}
      </div>

      <div aria-hidden="true" className="flex items-center justify-end gap-1 text-xs text-faint">
        Menos
        {HEAT.map((c) => (
          <span key={c} className="size-3.5 rounded" style={{ background: c }} />
        ))}
        Más
      </div>

      <p className="text-sm" aria-live="polite">
        {detail
          ? `${dayLabel(detail.day)}: ${formatUsd(detail.expensesUsd)} en ${gastos(detail.expensesCount)}.`
          : "Toca un día para ver cuánto gastaste."}
      </p>

      <div className="flex flex-col gap-2.5">
        <h3 className="text-[13px] font-semibold text-muted">Promedio por día de la semana</h3>
        {maxAverage > 0 ? (
          <p className="text-sm text-muted">
            Gastas más los {WEEKDAY_NAMES[top.weekday]}: {formatUsd(top.averageUsd)} en promedio.
          </p>
        ) : null}
        <ul aria-hidden="true" className="flex flex-col gap-2">
          {averages.map((a) => (
            <li key={a.weekday} className="flex items-center gap-3 text-xs text-faint">
              <span className="w-8">{WEEKDAYS[a.weekday]}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-chip">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${maxAverage > 0 ? (a.averageUsd / maxAverage) * 100 : 0}%` }}
                />
              </span>
              <span className="w-20 text-right">{formatUsd(a.averageUsd)}</span>
            </li>
          ))}
        </ul>
        <DataTable
          headers={["Día", "Promedio", "Veces en el rango"]}
          rows={averages.map((a) => [
            WEEKDAY_NAMES[a.weekday],
            formatUsd(a.averageUsd),
            String(a.days),
          ])}
        />
      </div>
    </div>
  );
}

function MonthButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full bg-chip text-foreground disabled:opacity-30"
    >
      {children}
    </button>
  );
}
