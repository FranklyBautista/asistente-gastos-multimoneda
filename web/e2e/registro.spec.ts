import { createClient } from "@supabase/supabase-js";
import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * Registro manual (Fase 14): sin el bot, desde el «+» se anota un gasto, un cambio y una
 * deuda; la deuda se paga, el pago se borra y la deuda se anula; y todo lo anotado se borra.
 * El usuario se crea con la llave de servicio de Supabase local, que solo usa esta prueba.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:55321";
const secretKey = process.env.SUPABASE_SECRET_KEY;
test.skip(!secretKey, "Falta SUPABASE_SECRET_KEY (sale de `supabase status`)");

const shown = (locator: Locator) => locator.filter({ visible: true });

const admin = createClient(url, secretKey ?? "", { auth: { persistSession: false } });
const telegramId = 800_000_000_000 + Math.floor(Math.random() * 99_999_999_999);
const email = `registro-${telegramId}@test.invalid`;
const password = "contraseña-de-prueba-123";
let authUserId = "";
let userId = "";
let rateId = 0;

test.beforeAll(async () => {
  const { data: auth, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authError) throw authError;
  authUserId = auth.user.id;
  const { data: user, error } = await admin
    .from("users")
    .insert({ telegram_id: telegramId, display_name: "Registro E2E", auth_user_id: authUserId })
    .select("id")
    .single();
  if (error) throw error;
  userId = user.id;

  // Una tasa del peso de hace 30 horas: si es la última, el formulario avisa que es vieja.
  const { data: rate, error: rateError } = await admin
    .from("exchange_rates")
    .insert({
      currency: "COP",
      source: "fx",
      usd_per_unit: 0.00025,
      fetched_at: new Date(Date.now() - 30 * 3_600_000).toISOString(),
    })
    .select("id")
    .single();
  if (rateError) throw rateError;
  rateId = rate.id;
});

test.afterAll(async () => {
  await admin.from("users").delete().eq("telegram_id", telegramId);
  if (authUserId) await admin.auth.admin.deleteUser(authUserId);
  if (rateId) await admin.from("exchange_rates").delete().eq("id", rateId);
});

async function login(page: Page) {
  await page.goto("/login");
  await shown(page.getByLabel("Correo")).fill(email);
  await shown(page.getByLabel("Contraseña")).fill(password);
  await shown(page.getByRole("button", { name: "Entrar" })).click();
  await expect(page).toHaveURL(/\/$/);
}

async function choose(page: Page, what: "Gasto" | "Cambio" | "Deuda") {
  await shown(page.getByRole("link", { name: "Anotar" })).click();
  await expect(page).toHaveURL(/\/nuevo$/);
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(`^${what} `) })
    .click();
}

test("gasto, cambio y deuda a mano, y borrar lo anotado", async ({ page }) => {
  // El navegador confirma cada borrado.
  page.on("dialog", (dialog) => void dialog.accept());
  await login(page);

  // Gasto: el concepto genérico lo rechaza la base; uno real se anota y aparece en la lista.
  await choose(page, "Gasto");
  await expect(page.getByRole("heading", { name: "Nuevo gasto" })).toBeVisible();
  await page.getByLabel("Monto en USD").fill("12,50");
  await page.getByLabel("Concepto").fill("gasto");
  await page.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(page.getByText(/Escribe en qué fue/)).toBeVisible();
  // Lo escrito sigue ahí: el error no vacía el formulario.
  await expect(page.getByLabel("Monto en USD")).toHaveValue("12,50");
  await page.getByLabel("Concepto").fill("pasaje");
  await page.getByRole("radio", { name: "transporte" }).check();
  await page.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(page).toHaveURL(/\/movimientos\?anotado=expense/);
  await expect(page.getByRole("status")).toHaveText("Gasto anotado.");
  await expect(page.getByRole("link", { name: /pasaje/ })).toBeVisible();

  // Borrarlo desde su edición.
  await page.getByRole("link", { name: /pasaje/ }).click();
  // El detalle dice cuánto había en dólares antes del gasto y cuánto quedó.
  const balance = page.getByRole("region", { name: "Saldo en USD" });
  await expect(balance).toContainText("Antes0,00");
  await expect(balance).toContainText("Después-12,50 USD");

  // Corregir el concepto: vacío o genérico no se acepta; uno real se guarda.
  // La página de «Nuevo gasto» sigue montada y oculta (Cache Components): solo la visible.
  const concept = shown(page.getByLabel("Concepto"));
  await expect(concept).toHaveValue("pasaje");
  await concept.fill("ingreso");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText(/Escribe en qué fue/)).toBeVisible();
  await concept.fill("pasaje en bus");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/movimientos\?editado=1/);
  await page.getByRole("link", { name: /pasaje en bus/ }).click();
  await page.getByRole("button", { name: "Borrar movimiento" }).click();
  await expect(page).toHaveURL(/\/movimientos\?borrado=1/);
  await expect(page.getByRole("link", { name: /pasaje/ })).toHaveCount(0);

  // Cambio de dólares a pesos, con el aviso si la tasa del peso es vieja.
  await choose(page, "Cambio");
  await page.getByLabel("Entregaste (USD)").fill("10");
  await page.getByLabel("Entra a").selectOption({ label: "efectivo COP · COP" });
  await page.getByLabel("Recibiste (COP)").fill("41000");
  const { data: latest } = await admin
    .from("latest_rates")
    .select("fetched_at")
    .eq("currency", "COP")
    .single();
  if (Date.now() - Date.parse(latest!.fetched_at!) > 6 * 3_600_000) {
    await expect(page.getByRole("note")).toContainText("La tasa de COP");
  }
  await page.getByRole("button", { name: "Guardar cambio" }).click();
  await expect(page).toHaveURL(/\/cambios\?anotado=1/);
  const exchanges = page.getByRole("list", { name: "Cambios" });
  await expect(exchanges).toContainText("10,00 USD");
  await page.getByRole("button", { name: /Borrar el cambio de 10,00 USD/ }).click();
  await expect(page).toHaveURL(/\/cambios\?borrado=1/);
  await expect(page.getByRole("list", { name: "Cambios" })).toHaveCount(0);

  // Deuda: se anota, se paga entera, se borra el pago y se anula.
  await choose(page, "Deuda");
  await page.getByLabel("¿A quién le debes?").fill("Miguel");
  await page.getByLabel("Monto en USD").fill("20");
  await page.getByRole("button", { name: "Guardar deuda" }).click();
  await expect(page).toHaveURL(/\/deudas\?anotada=1/);
  await page.getByRole("link", { name: /Le debes 20,00 USD a Miguel/ }).click();
  await page.getByRole("button", { name: "Guardar pago" }).click();
  await expect(page.getByRole("status")).toHaveText("Guardado. La deuda quedó saldada.");
  await expect(page.getByRole("button", { name: "Anular deuda" })).toHaveCount(0);
  await page.getByRole("button", { name: "Borrar pago de 20,00 USD" }).click();
  await expect(page.getByRole("list", { name: "Pagos" })).toHaveCount(0);
  await page.getByRole("button", { name: "Anular deuda" }).click();
  await expect(page).toHaveURL(/\/deudas\?anulada=1/);
  await expect(page.getByRole("status")).toHaveText("Deuda anulada.");

  // En la base: todo anotado y borrado, nunca a medias.
  const { data: txs } = await admin
    .from("transactions")
    .select("description, deleted_at")
    .eq("user_id", userId);
  expect(txs).toHaveLength(2); // el pasaje y el movimiento del pago
  expect(txs!.every((t) => t.deleted_at)).toBe(true);
  const { data: debts } = await admin.from("debts").select("cancelled_at").eq("user_id", userId);
  expect(debts).toHaveLength(1);
  expect(debts![0].cancelled_at).not.toBeNull();
});
