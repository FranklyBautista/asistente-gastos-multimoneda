import { useWindowDimensions } from "react-native";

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

/**
 * Colores de las gráficas de la Fase 16.
 * - categories: 5 tonos en orden fijo para las categorías (azul, naranja, aqua, amarillo,
 *   magenta) y `other` para «otras». Validados con el validador de la skill dataviz sobre la
 *   superficie #181a20: banda de luminosidad, croma, separación para daltonismo (peor par
 *   ΔE 11,1) y contraste ≥ 3:1. El color sigue a la categoría, nunca a su puesto.
 * - heat: el calendario, una sola escala de azul de oscuro (poco) a claro (mucho); el 0 va en
 *   el gris de los chips.
 * - previous: el periodo con el que se compara, en gris al lado del acento.
 */
export const chartColors = {
  categories: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"],
  other: "#848e9c",
  heat: ["#2b3139", "#0f4a96", "#1b64be", "#338ced", "#84b9f3"],
  previous: "#5e6673",
} as const;

/**
 * Plus Jakarta Sans, la misma de la web (web/src/app/layout.tsx). `_layout.tsx` carga sus cinco
 * pesos bajo esta sola familia (SDK 58), así que `fontWeight` elige el archivo como con la
 * fuente del sistema; `Text` (components/text.tsx) la pone por defecto.
 */
export const fontFamily = "PlusJakartaSans";

export const fontFiles = [
  {
    weight: 400,
    path: require("@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf"),
  },
  {
    weight: 500,
    path: require("@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf"),
  },
  {
    weight: 600,
    path: require("@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf"),
  },
  {
    weight: 700,
    path: require("@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf"),
  },
  {
    weight: 800,
    path: require("@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf"),
  },
] as const;

/**
 * Para textos dentro de una forma de tamaño fijo (el círculo de Inicio, el tab bar): crecen con
 * la letra del teléfono hasta un 40 % y, si aun así no caben, se encogen en una sola línea.
 * El resto del texto crece sin tope y se reacomoda.
 */
export const fitInShape = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  maxFontSizeMultiplier: 1.4,
} as const;

/**
 * `true` con la letra del teléfono en 130 % o más: las filas de dos columnas (qué fue a la
 * izquierda, monto a la derecha) se apilan para que ninguna se quede sin ancho.
 */
export function useLargeText() {
  return useWindowDimensions().fontScale >= 1.3;
}

/** Forma: tarjetas 24, filas y campos 18, botones y chips en píldora. */
export const radius = { card: 24, row: 18, pill: 999 } as const;
