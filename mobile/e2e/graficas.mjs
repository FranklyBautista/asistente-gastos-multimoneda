// Datos para revisar a mano las gráficas de la Fase 16, siempre contra Supabase LOCAL.
//
//   node e2e/graficas.mjs crear    crea un usuario vinculado con 13 meses de movimientos en USD
//                                  y guarda correo y contraseña en e2e/.graficas.json
//   node e2e/graficas.mjs borrar   borra el usuario y todo lo suyo
//
// Los gastos siguen patrones fáciles de reconocer en las gráficas: el sueldo entra el día 15,
// comida casi todos los días, ocio sobre todo los viernes y sábados, servicios el día 5 y un
// gasto a las 23:30 de Caracas (03:30 UTC del día siguiente) para revisar el corte por día.
// Necesita SUPABASE_SECRET_KEY (sale de `supabase status`).
import { randomBytes } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:55321";
const secretKey = process.env.SUPABASE_SECRET_KEY;
const file = join(dirname(fileURLToPath(import.meta.url)), ".graficas.json");

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  throw new Error(`Solo contra Supabase local; SUPABASE_URL es ${url}`);
}
if (!secretKey) throw new Error("Falta SUPABASE_SECRET_KEY (sale de `supabase status`)");

const admin = createClient(url, secretKey, { auth: { persistSession: false } });

// Generador fijo: las mismas cifras en cada corrida.
let seed = 42;
function random() {
  seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
  return seed / 2 ** 31;
}

async function crear() {
  const telegramId = 900_000_000_000 + Math.floor(Math.random() * 99_999_999_999);
  const email = `graficas-${telegramId}@test.invalid`;
  const password = randomBytes(12).toString("hex");

  const { data: auth, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authError) throw authError;
  const { data: user, error } = await admin
    .from("users")
    .insert({
      telegram_id: telegramId,
      display_name: "Gráficas",
      auth_user_id: auth.user.id,
      default_currency: "USD",
    })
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
    .select("id, name, kind")
    .is("user_id", null);
  const id = (name, kind = "expense") =>
    (
      categories.find((c) => c.name === name && c.kind === kind) ??
      categories.find((c) => c.kind === kind)
    ).id;

  const rows = [];
  const add = (day, kind, amount, category, description, hourUtc = 16) => {
    const value = Math.round(amount * 100) / 100;
    rows.push({
      user_id: user.id,
      account_id: account.id,
      currency: "USD",
      usd_per_unit: 1,
      rate_source: "pivot",
      kind,
      amount: value,
      amount_usd: value,
      category_id: id(category, kind),
      description,
      occurred_at: `${day}T${String(hourUtc).padStart(2, "0")}:00:00Z`,
    });
  };

  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 12, 1));
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay(); // 0 domingo … 6 sábado
    const month = d.getUTCMonth();
    // El gasto crece un poco cada mes, para que la línea tenga tendencia.
    const growth = 1 + ((d - start) / (365 * 86_400_000)) * 0.4;
    if (d.getUTCDate() === 15) add(day, "income", 900 + (month % 3) * 50, "salario", "sueldo");
    if (d.getUTCDate() === 5) add(day, "expense", 60 * growth, "servicios", "luz e internet");
    if (random() < 0.8) add(day, "expense", (4 + random() * 10) * growth, "comida", "almuerzo");
    if (weekday === 5 || weekday === 6) {
      add(day, "expense", (15 + random() * 25) * growth, "ocio", "salida");
    }
    if (weekday >= 1 && weekday <= 5 && random() < 0.5) {
      add(day, "expense", 2 + random() * 3, "transporte", "pasaje");
    }
    if (random() < 0.06) add(day, "expense", 20 + random() * 40, "salud", "farmacia");
    if (random() < 0.05) add(day, "expense", 30 + random() * 60, "otros", "ropa");
    if (random() < 0.04) add(day, "expense", 10 + random() * 20, "otros", "curso");
  }
  // 23:30 en Caracas = 03:30 UTC del día siguiente: debe caer en el día anterior.
  const yesterday = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);
  const todayDay = today.toISOString().slice(0, 10);
  rows.push({
    ...rows.at(-1),
    kind: "expense",
    amount: 77,
    amount_usd: 77,
    category_id: id("ocio"),
    description: `cena tarde del ${yesterday}`,
    occurred_at: `${todayDay}T03:30:00Z`,
  });

  for (let i = 0; i < rows.length; i += 500) {
    const { error: txError } = await admin.from("transactions").insert(rows.slice(i, i + 500));
    if (txError) throw txError;
  }
  writeFileSync(file, JSON.stringify({ email, password, telegramId, authUserId: auth.user.id }));
  console.log(
    `Usuario ${email} con ${rows.length} movimientos desde ${start.toISOString().slice(0, 10)}`,
  );
  console.log(`Contraseña: ${password}`);
}

async function borrar() {
  let datos;
  try {
    datos = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return;
  }
  await admin.from("users").delete().eq("telegram_id", datos.telegramId);
  await admin.auth.admin.deleteUser(datos.authUserId);
  rmSync(file, { force: true });
  console.log(`Borrado ${datos.email}`);
}

const comandos = { crear, borrar };
const comando = comandos[process.argv[2]];
if (!comando) throw new Error("Uso: node e2e/graficas.mjs crear|borrar");
await comando();
