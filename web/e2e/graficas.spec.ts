import { createClient } from "@supabase/supabase-js";
import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * Gráficas de la Fase 16: tendencia, comparación «a la misma altura», calendario de calor y
 * el rango personalizado. Los datos se crean con la llave de servicio de Supabase local.
 *
 * 30 USD de comida hoy y 10 USD el día 1 del mes pasado (a mediodía de Caracas): este mes
 * contra el mes pasado a la misma altura da 30 frente a 10, un 200 % más.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:55321";
const secretKey = process.env.SUPABASE_SECRET_KEY;
test.skip(!secretKey, "Falta SUPABASE_SECRET_KEY (sale de `supabase status`)");

const shown = (locator: Locator) => locator.filter({ visible: true });

const admin = createClient(url, secretKey ?? "", { auth: { persistSession: false } });
const telegramId = 700_000_000_000 + Math.floor(Math.random() * 99_999_999_999);
const email = `graficas-${telegramId}@test.invalid`;
const password = "contraseña-de-prueba-123";
let authUserId = "";

// Días locales de Caracas (la zona por defecto de los usuarios).
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
const [year, month] = today.split("-").map(Number);
const lastMonthFirst = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
const noon = (day: string) => `${day}T16:00:00Z`; // 12:00 en Caracas (UTC−4)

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
    .insert({ telegram_id: telegramId, display_name: "Gráficas E2E", auth_user_id: authUserId })
    .select("id")
    .single();
  if (error) throw error;
  const { data: account } = await admin
    .from("accounts")
    .select("id")
    .eq("user_id", user.id)
    .eq("currency", "USD")
    .single();
  const { data: categories } = await admin
    .from("categories")
    .select("id, name")
    .is("user_id", null);
  const comida = categories!.find((c) => c.name === "comida")!.id;
  const expense = (amount: number, day: string) => ({
    user_id: user.id,
    account_id: account!.id,
    currency: "USD",
    kind: "expense",
    amount,
    category_id: comida,
    description: "almuerzo",
    usd_per_unit: 1,
    rate_source: "pivot",
    amount_usd: amount,
    occurred_at: noon(day),
  });
  const { error: txError } = await admin
    .from("transactions")
    .insert([expense(30, today), expense(10, lastMonthFirst)]);
  if (txError) throw txError;
});

test.afterAll(async () => {
  await admin.from("users").delete().eq("telegram_id", telegramId);
  if (authUserId) await admin.auth.admin.deleteUser(authUserId);
});

async function login(page: Page) {
  await page.goto("/login");
  await shown(page.getByLabel("Correo")).fill(email);
  await shown(page.getByLabel("Contraseña")).fill(password);
  await shown(page.getByRole("button", { name: "Entrar" })).click();
  await expect(page).toHaveURL(/\/$/);
}

const card = (page: Page, title: string) =>
  shown(page.locator("section").filter({ has: page.getByRole("heading", { name: title }) }));

test("tendencia, comparación, calendario y rango personalizado", async ({ page }) => {
  await login(page);

  // Tendencia con 3 meses: las dos gráficas y la categoría en la tabla.
  await page.goto("/graficas?vista=tendencia&rango=3m");
  await expect(card(page, "Ingresos y gastos")).toBeVisible();
  const stack = card(page, "Gasto por mes y categoría");
  await stack.getByText("Ver datos").click();
  await expect(stack.getByRole("columnheader", { name: "comida" })).toBeVisible();

  // Comparar: este mes contra el pasado a la misma altura.
  await page.goto("/graficas?vista=comparar");
  await expect(shown(page.getByTestId("comparison-verdict"))).toHaveText(
    "$30,00 frente a $10,00. Gastaste un 200 % más.",
  );
  await shown(page.getByRole("link", { name: "Mismo periodo del año pasado" })).click();
  await expect(page).toHaveURL(/comparar=anio/);
  await expect(card(page, "Comparar con otro periodo")).toContainText(
    "así que no hay con qué comparar",
  );

  // Calendario: el día de hoy dice cuánto se gastó.
  await page.goto("/graficas?vista=calendario");
  await shown(page.getByRole("button", { name: /: \$30,00$/ })).click();
  await expect(card(page, "¿Qué días gastas más?")).toContainText(": $30,00 en 1 gasto.");

  // Personalizado: un rango invertido se rechaza y se queda en «Este mes».
  await page.goto(`/graficas?rango=personalizado&desde=${today}&hasta=${lastMonthFirst}`);
  await expect(
    shown(page.getByRole("region", { name: "Rango de fechas" })).getByRole("alert"),
  ).toHaveText("La fecha inicial debe ser anterior a la final.");

  // Uno válido desde el formulario: del día 1 del mes pasado a hoy suma los dos gastos.
  await page.goto("/graficas?rango=personalizado");
  await shown(page.getByLabel("Desde")).fill(lastMonthFirst);
  await shown(page.getByLabel("Hasta")).fill(today);
  await shown(page.getByRole("button", { name: "Aplicar" })).click();
  await expect(page).toHaveURL(new RegExp(`desde=${lastMonthFirst}&hasta=${today}`));
  await expect(card(page, "Gasto por categoría")).toContainText("total $40,00");
});
