/**
 * Los mismos colores que la web (web/src/app/globals.css): negro carbón, grises y el blanco
 * como acento; el verde positive solo para ingresos y lo que te favorece. Contrastes: muted,
 * faint y positive pasan 4.5:1 sobre las superficies; sobre el acento blanco va onAccent.
 */
export const colors = {
  background: "#0b0e11",
  surface: "#181a20",
  field: "#0b0e11",
  chip: "#2b3139",
  line: "rgba(255, 255, 255, 0.08)",
  foreground: "#eaecef",
  muted: "#b7bdc6",
  faint: "#848e9c",
  accent: "#f5f5f5",
  accentSoft: "#eaecef",
  onAccent: "#0b0e11",
  positive: "#0ecb81",
  danger: "#f6465d",
  warn: "#f0b90b",
} as const;

/** Forma: tarjetas 24, filas y campos 18, botones y chips en píldora. */
export const radius = { card: 24, row: 18, pill: 999 } as const;
