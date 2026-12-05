import {
  addMonths,
  calendarWeeks,
  categoryStack,
  comparisonRange,
  comparisonRows,
  heatLevel,
  percentChange,
  presetRange,
  rangeLabel,
  rangeMonths,
  trend,
  trendLabel,
  validateRange,
  weekdayAverages,
  weekStart,
} from "../trends";

describe("fechas", () => {
  test("mover meses respeta el fin de mes y el 29 de febrero", () => {
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-11-30", -1)).toBe("2026-10-31");
    expect(addMonths("2028-02-29", -12)).toBe("2027-02-28");
    expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
  });

  test("las semanas empiezan el lunes", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // domingo
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // lunes
  });
});

describe("rango de fechas", () => {
  const today = "2026-12-04";

  test("los atajos terminan hoy y empiezan en un día 1", () => {
    expect(presetRange("mes", today)).toEqual({ from: "2026-12-01", to: today });
    expect(presetRange("3m", today)).toEqual({ from: "2026-10-01", to: today });
    expect(presetRange("12m", today)).toEqual({ from: "2026-01-01", to: today });
    expect(presetRange("anio", today)).toEqual({ from: "2026-01-01", to: today });
  });

  test("rechaza rangos invertidos, futuros o de más de 24 meses", () => {
    expect(validateRange("2026-12-04", "2026-12-01", today, null)).toEqual({
      ok: false,
      error: "La fecha inicial debe ser anterior a la final.",
    });
    expect(validateRange("2026-12-01", "2026-12-05", today, null)).toMatchObject({ ok: false });
    expect(validateRange("2024-12-01", "2026-12-04", today, null)).toEqual({
      ok: false,
      error: "El rango puede ser de hasta 24 meses.",
    });
    expect(validateRange("2024-12-05", "2026-12-04", today, null)).toMatchObject({ ok: true });
  });

  test("recorta el inicio al primer movimiento", () => {
    expect(validateRange("2026-01-01", today, today, "2026-11-08")).toEqual({
      ok: true,
      range: { from: "2026-11-08", to: today },
    });
    // Si el primer movimiento es posterior al rango, no lo toca.
    expect(validateRange("2026-01-01", "2026-03-31", today, "2026-11-08")).toEqual({
      ok: true,
      range: { from: "2026-01-01", to: "2026-03-31" },
    });
  });
});

describe("comparación a la misma altura", () => {
  test("este mes contra el pasado, del 1 al mismo día", () => {
    expect(comparisonRange({ from: "2026-12-01", to: "2026-12-04" }, "anterior")).toEqual({
      from: "2026-11-01",
      to: "2026-11-04",
    });
  });

  test("tres meses contra los tres anteriores", () => {
    expect(comparisonRange({ from: "2026-10-01", to: "2026-12-04" }, "anterior")).toEqual({
      from: "2026-07-01",
      to: "2026-09-04",
    });
  });

  test("un rango a mitad de mes se compara con los mismos días justo antes", () => {
    expect(comparisonRange({ from: "2026-11-10", to: "2026-11-24" }, "anterior")).toEqual({
      from: "2026-10-26",
      to: "2026-11-09",
    });
  });

  test("marzo completo contra febrero completo", () => {
    expect(comparisonRange({ from: "2026-03-01", to: "2026-03-31" }, "anterior")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  test("el año pasado son las mismas fechas", () => {
    expect(comparisonRange({ from: "2026-12-01", to: "2026-12-04" }, "anio")).toEqual({
      from: "2025-12-01",
      to: "2025-12-04",
    });
  });

  test("la variación es null si antes no hubo gasto", () => {
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(80, 100)).toBe(-20);
    expect(percentChange(50, 0)).toBeNull();
  });

  test("une las categorías de los dos periodos y junta el resto en «otras»", () => {
    const current = [
      { category: "comida", totalUsd: 50 },
      { category: "transporte", totalUsd: 20 },
    ];
    const previous = [
      { category: "comida", totalUsd: 40 },
      { category: "salud", totalUsd: 15 },
    ];
    expect(comparisonRows(current, previous)).toEqual([
      { category: "comida", current: 50, previous: 40 },
      { category: "transporte", current: 20, previous: 0 },
      { category: "salud", current: 0, previous: 15 },
    ]);
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((c, i) => ({
      category: c,
      totalUsd: 70 - i * 10,
    }));
    const rows = comparisonRows(many, []);
    expect(rows).toHaveLength(6);
    expect(rows[5]).toEqual({ category: "otras categorías", current: 30, previous: 0 });
  });
});

describe("tendencia", () => {
  const day = (d: string, expensesUsd: number, incomeUsd = 0) => ({
    day: d,
    expensesUsd,
    incomeUsd,
  });

  test("con dos meses completos o más suma por mes y marca los meses cortados", () => {
    const range = { from: "2026-09-15", to: "2026-12-04" };
    const t = trend(
      [
        day("2026-09-15", 10),
        day("2026-10-31", 5, 100),
        day("2026-11-03", 27),
        day("2026-12-02", 4),
      ],
      range,
    );
    expect(t.unit).toBe("month");
    expect(t.points).toEqual([
      { start: "2026-09-01", incomeUsd: 0, expensesUsd: 10, partial: true },
      { start: "2026-10-01", incomeUsd: 100, expensesUsd: 5, partial: false },
      { start: "2026-11-01", incomeUsd: 0, expensesUsd: 27, partial: false },
      { start: "2026-12-01", incomeUsd: 0, expensesUsd: 4, partial: true },
    ]);
    expect(trendLabel(t.points[0], t.unit, range)).toBe("sep (15–30)");
    expect(trendLabel(t.points[1], t.unit, range)).toBe("oct");
    expect(trendLabel(t.points[3], t.unit, range)).toBe("dic (1–4)");
  });

  test("dos meses a medias van por semana, no en dos puntos sueltos", () => {
    const t = trend([day("2026-11-10", 3), day("2026-12-04", 2)], {
      from: "2026-11-10",
      to: "2026-12-04",
    });
    expect(t.unit).toBe("week");
  });

  test("dentro de un solo mes suma por semana", () => {
    const t = trend([day("2026-12-01", 3), day("2026-12-04", 2), day("2026-12-07", 9)], {
      from: "2026-12-01",
      to: "2026-12-07",
    });
    expect(t.unit).toBe("week");
    expect(t.points.map((p) => [p.start, p.expensesUsd])).toEqual([
      ["2026-11-30", 5],
      ["2026-12-07", 9],
    ]);
  });
});

describe("composición por categoría", () => {
  test("el top se calcula sobre todo el rango y los meses sin gasto salen en cero", () => {
    const stack = categoryStack(
      [
        { month: "2026-10-01", category: "comida", totalUsd: 10 },
        { month: "2026-12-01", category: "comida", totalUsd: 30 },
        { month: "2026-12-01", category: "salud", totalUsd: 5 },
      ],
      { from: "2026-10-01", to: "2026-12-04" },
    );
    expect(stack.categories).toEqual(["comida", "salud"]);
    expect(stack.months).toEqual([
      { month: "2026-10-01", values: [10, 0], total: 10 },
      { month: "2026-11-01", values: [0, 0], total: 0 },
      { month: "2026-12-01", values: [30, 5], total: 35 },
    ]);
  });

  test("más de seis categorías: cinco y «otras»", () => {
    const rows = ["a", "b", "c", "d", "e", "f", "g"].map((c, i) => ({
      month: "2026-12-01",
      category: c,
      totalUsd: 70 - i * 10,
    }));
    const stack = categoryStack(rows, { from: "2026-12-01", to: "2026-12-04" });
    expect(stack.categories).toEqual(["a", "b", "c", "d", "e", "otras categorías"]);
    expect(stack.months[0].values).toEqual([70, 60, 50, 40, 30, 30]);
  });
});

describe("calendario de calor", () => {
  test("diciembre de 2026 empieza un martes y tiene 5 semanas", () => {
    const weeks = calendarWeeks("2026-12-01", { from: "2026-12-01", to: "2026-12-04" });
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]).toEqual({ day: "2026-12-01", inRange: true });
    expect(weeks[0][4]).toEqual({ day: "2026-12-04", inRange: true });
    expect(weeks[0][5]).toEqual({ day: "2026-12-05", inRange: false });
    expect(weeks[4][3]).toEqual({ day: "2026-12-31", inRange: false });
    expect(weeks[4][4]).toBeNull();
  });

  test("los meses del rango para moverse con ‹ ›", () => {
    expect(rangeMonths({ from: "2026-10-15", to: "2026-12-04" })).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
  });

  test("cinco niveles de color", () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(1, 100)).toBe(1);
    expect(heatLevel(50, 100)).toBe(2);
    expect(heatLevel(100, 100)).toBe(4);
    expect(heatLevel(5, 0)).toBe(0);
  });

  test("el promedio divide entre todas las veces que aparece el día", () => {
    // Dos lunes (30 nov y 7 dic): 10 USD en uno y nada en el otro → 5 USD.
    const averages = weekdayAverages([
      { day: "2026-11-30", expensesUsd: 10 },
      { day: "2026-12-07", expensesUsd: 0 },
      { day: "2026-12-04", expensesUsd: 8 },
    ]);
    expect(averages[0]).toEqual({ weekday: 0, averageUsd: 5, days: 2 });
    expect(averages[4]).toEqual({ weekday: 4, averageUsd: 8, days: 1 });
    expect(averages[6]).toEqual({ weekday: 6, averageUsd: 0, days: 0 });
  });
});

test("los rangos se escriben cortos", () => {
  expect(rangeLabel({ from: "2026-12-01", to: "2026-12-04" })).toBe("1–4 dic 2026");
  expect(rangeLabel({ from: "2026-11-28", to: "2026-12-04" })).toBe("28 nov – 4 dic 2026");
  expect(rangeLabel({ from: "2025-12-15", to: "2026-01-04" })).toBe("15 dic 2025 – 4 ene 2026");
  expect(rangeLabel({ from: "2026-12-04", to: "2026-12-04" })).toBe("4 dic 2026");
});
