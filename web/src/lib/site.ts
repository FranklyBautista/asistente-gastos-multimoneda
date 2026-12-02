/**
 * Datos públicos de la página /descargar. Al publicar un APK nuevo (release `mobile-vX.Y.Z`,
 * ver `mobile/README.md`), actualiza la versión y el tamaño aquí, igual que los enlaces del README.
 */
export const SITE_URL = "https://asistente-gastos-multimoneda.vercel.app";
export const REPO_URL = "https://github.com/FranklyBautista/asistente-gastos-multimoneda";

const APK_VERSION = "1.1.0";

export const APK = {
  version: APK_VERSION,
  /** Tamaño del asset `asistente-gastos.apk` del release, en MB. */
  sizeMb: 47,
  url: `${REPO_URL}/releases/download/mobile-v${APK_VERSION}/asistente-gastos.apk`,
} as const;
