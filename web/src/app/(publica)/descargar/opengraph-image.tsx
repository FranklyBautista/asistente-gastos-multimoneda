import { ImageResponse } from "next/og";

export const alt = "Asistente de gastos multimoneda: Bs, COP, USD y USDT anotados desde Telegram";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CURRENCIES = [
  ["Bs", "#f0b90b"],
  ["COP", "#5aa9ff"],
  ["USD", "#0ecb81"],
  ["USDT", "#3dd6b5"],
] as const;

/** Vista previa al compartir el enlace (LinkedIn, WhatsApp, X): 1200×630 con los colores de la web. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#0b0e11",
        color: "#eaecef",
      }}
    >
      <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#848e9c" }}>
        Bot de Telegram · App Android · Web
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
          Tus gastos en cuatro monedas, anotados como hablas.
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          {CURRENCIES.map(([label, color]) => (
            <div
              key={label}
              style={{
                display: "flex",
                padding: "10px 26px",
                borderRadius: 999,
                border: `2px solid ${color}`,
                color,
                fontSize: 30,
                fontWeight: 700,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>
        Asistente de gastos multimoneda
      </div>
    </div>,
    size,
  );
}
