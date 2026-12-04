import { expect, test } from "@playwright/test";

import { APK } from "../src/lib/site";

/**
 * La página pública se enlaza desde el README, el CV y LinkedIn: si un cambio en `proxy.ts`
 * vuelve a exigir sesión, nadie lo notaría. No necesita cuenta ni datos.
 */
test("se ve sin sesión y el botón apunta al APK del release", async ({ page }) => {
  const response = await page.goto("/descargar");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/descargar$/);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("cuatro monedas");
  const download = page.getByRole("link", { name: "Descargar para Android" });
  await expect(download).toHaveAttribute("href", APK.url);
  expect(APK.url).toMatch(/\/releases\/download\/mobile-v[\d.]+\/asistente-gastos\.apk$/);

  await expect(page.getByRole("heading", { name: "Cómo instalarla" })).toBeVisible();
});

test("la política de privacidad se ve sin sesión y se enlaza desde el pie", async ({ page }) => {
  await page.goto("/descargar");
  await page.getByRole("link", { name: "Privacidad" }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacidad");
  await expect(page.getByRole("heading", { name: "Cómo borrar tu cuenta" })).toBeVisible();
});

test("robots.txt deja indexar solo las páginas públicas", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain("Allow: /descargar");
  expect(body).toContain("Disallow: /");
});

test("la raíz sin sesión lleva a la página pública y otra ruta del panel al login", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/descargar$/);
  await page.goto("/movimientos");
  await expect(page).toHaveURL(/\/login$/);
});

test("comparte con imagen de vista previa", async ({ page, request }) => {
  await page.goto("/descargar");
  const image = page.locator('meta[property="og:image"]');
  const url = new URL((await image.getAttribute("content")) ?? "");
  // En producción la URL es absoluta al dominio de Vercel; aquí se pide al servidor local.
  const res = await request.get(url.pathname + url.search);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
});
