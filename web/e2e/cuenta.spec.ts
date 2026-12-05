import { createClient } from "@supabase/supabase-js";
import { expect, type Locator, type Page, test } from "@playwright/test";

import { DEMO } from "../src/lib/site";

/**
 * Fase 15: borrar la cuenta desde «Tu cuenta» y entrar a la demo desde /descargar. La cuenta
 * de prueba se crea con la llave de servicio de Supabase local, que solo usan las pruebas.
 * La demo la siembra `supabase/demo/reset.sql` (en el CI, el paso «Cuenta demo»).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:55321";
const secretKey = process.env.SUPABASE_SECRET_KEY;
test.skip(!secretKey, "Falta SUPABASE_SECRET_KEY (sale de `supabase status`)");

const admin = createClient(url, secretKey ?? "", { auth: { persistSession: false } });
const shown = (locator: Locator) => locator.filter({ visible: true });

async function onPage(page: Page, path: RegExp, heading: string) {
  await expect(page).toHaveURL(path);
  await expect(shown(page.getByRole("heading", { name: heading }))).toBeVisible();
}

test("borrar la cuenta se lleva el usuario del bot, sus datos y la cuenta de Auth", async ({
  page,
}) => {
  const telegramId = 800_000_000_000 + Math.floor(Math.random() * 99_999_999_999);
  const email = `e2e-borrar-${telegramId}@test.invalid`;
  const password = "contraseña-de-prueba-123";

  const { data: auth, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authError) throw authError;
  const { data: user, error } = await admin
    .from("users")
    .insert({ telegram_id: telegramId, display_name: "Para borrar", auth_user_id: auth.user.id })
    .select("id")
    .single();
  if (error) throw error;

  try {
    await page.goto("/login");
    await onPage(page, /\/login$/, "¡Hola de nuevo!");
    await shown(page.getByLabel("Correo")).fill(email);
    await shown(page.getByLabel("Contraseña")).fill(password);
    await shown(page.getByRole("button", { name: "Entrar" })).click();
    await onPage(page, /\/$/, "Tus finanzas");

    await shown(page.getByRole("link", { name: "Tu cuenta" })).click();
    await onPage(page, /\/cuenta$/, "Tu cuenta");
    const remove = shown(page.getByRole("button", { name: "Borrar mi cuenta" }));
    await expect(remove).toBeDisabled();
    await shown(page.getByLabel(/para confirmar/)).fill("borrar");
    await remove.click();
    await onPage(page, /\/cuenta-borrada$/, "Tu cuenta se borró");

    const { count } = await admin
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("id", user.id);
    expect(count).toBe(0);
    const { data: gone } = await admin.auth.admin.getUserById(auth.user.id);
    expect(gone.user).toBeNull();

    // La sesión se cerró: el panel vuelve a pedir login.
    await page.goto("/movimientos");
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    await admin.from("users").delete().eq("telegram_id", telegramId);
    await admin.auth.admin.deleteUser(auth.user.id).catch(() => undefined);
  }
});

test("«Entrar a la demo» abre el panel con datos y la demo no se puede borrar", async ({
  page,
}) => {
  const { count } = await admin
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("is_demo", true);
  test.skip(!count, "Sin cuenta demo: corre supabase/demo/reset.sql");

  await page.goto("/descargar");
  await expect(shown(page.getByText(DEMO.email)).first()).toBeVisible();
  await shown(page.getByRole("button", { name: "Entrar a la demo" }))
    .first()
    .click();
  await onPage(page, /\/$/, "Tus finanzas");
  await expect(
    shown(page.getByText("Cuenta demo: lo que anotes se borra cada hora")),
  ).toBeVisible();
  await expect(shown(page.getByRole("listitem")).filter({ hasText: "Banco Bs" })).toBeVisible();

  await shown(page.getByRole("link", { name: "Tu cuenta" })).click();
  await onPage(page, /\/cuenta$/, "Tu cuenta");
  await expect(shown(page.getByText(/La cuenta demo no se puede borrar/))).toBeVisible();
  await expect(page.getByRole("button", { name: "Borrar mi cuenta" })).toHaveCount(0);
});
