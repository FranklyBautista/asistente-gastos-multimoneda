/**
 * Datos públicos de la página /descargar. Al publicar un APK nuevo (release `mobile-vX.Y.Z`,
 * ver `mobile/README.md`), actualiza la versión y el tamaño aquí, igual que los enlaces del README.
 */
export const SITE_URL = "https://asistente-gastos-multimoneda.vercel.app";
export const REPO_URL = "https://github.com/FranklyBautista/asistente-gastos-multimoneda";

const APK_VERSION = "1.2.0";

export const APK = {
  version: APK_VERSION,
  /** Tamaño del asset `asistente-gastos.apk` del release, en MB. */
  sizeMb: 47,
  url: `${REPO_URL}/releases/download/mobile-v${APK_VERSION}/asistente-gastos.apk`,
} as const;

/**
 * Cuenta demo con datos de ejemplo, para probar la app sin Telegram. La contraseña es pública
 * a propósito: el workflow `demo` corre `supabase/demo/reset.sql` cada hora, que la devuelve
 * a este correo y contraseña y borra lo que anotaron los visitantes. Si cambias uno, cambia
 * el otro.
 */
export const DEMO = {
  email: "demo@example.com",
  password: "probar-la-demo",
} as const;
