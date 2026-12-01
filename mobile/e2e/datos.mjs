// Datos de las pruebas de punta a punta con Maestro (.maestro/), siempre contra Supabase LOCAL.
//
//   node e2e/datos.mjs crear      crea un usuario vinculado con dos movimientos y guarda
//                                 correo y contraseña en e2e/.usuario.json
//   node e2e/datos.mjs verificar  comprueba en la base lo que hicieron los flujos
//   node e2e/datos.mjs borrar     borra el usuario y todo lo suyo
//
// Necesita SUPABASE_SECRET_KEY (sale de `supabase status`); .\tasks.ps1 mobile-e2e la pone sola.
import { randomBytes } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:55321";
const secretKey = process.env.SUPABASE_SECRET_KEY;
const file = join(dirname(fileURLToPath(import.meta.url)), ".usuario.json");

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
  throw new Error(`Solo contra Supabase local; SUPABASE_URL es ${url}`);
}
if (!secretKey) throw new Error("Falta SUPABASE_SECRET_KEY (sale de `supabase status`)");

const admin = createClient(url, secretKey, { auth: { persistSession: false } });

async function crear() {
  const telegramId = 900_000_000_000 + Math.floor(Math.random() * 99_999_999_999);
  const email = `maestro-${telegramId}@test.invalid`;
  // Una nueva en cada corrida, solo hex (inputText de Maestro no escribe la ñ en Android).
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
      display_name: "Maestro E2E",
      auth_user_id: auth.user.id,
      default_currency: "USD",
    })
    .select("id")
    .single();
  if (error) throw error;

  // Solo USD: no depende de tasas, así el saldo total es exacto (500 − 12 = 488).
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
  const category = (kind) => categories.find((c) => c.kind === kind).id;
  const base = { user_id: user.id, account_id: account.id, currency: "USD", usd_per_unit: 1 };
  const { error: txError } = await admin.from("transactions").insert([
    {
      ...base,
      kind: "income",
      amount: 500,
      amount_usd: 500,
      rate_source: "pivot",
      category_id: category("income"),
      description: "sueldo",
    },
    {
      ...base,
      kind: "expense",
      amount: 12,
      amount_usd: 12,
      rate_source: "pivot",
      category_id: categories.find((c) => c.name === "comida")?.id ?? category("expense"),
      description: "almuerzo",
    },
  ]);
  if (txError) throw txError;

  writeFileSync(file, JSON.stringify({ email, password, telegramId, authUserId: auth.user.id }));
  console.log(`Usuario de prueba ${email}`);
}

function leer() {
  return JSON.parse(readFileSync(file, "utf8"));
}

async function verificar() {
  const { telegramId } = leer();
  const { data: user, error } = await admin
    .from("users")
    .select("id, default_currency")
    .eq("telegram_id", telegramId)
    .single();
  if (error) throw error;
  const { data: lunch } = await admin
    .from("transactions")
    .select("id, amount")
    .eq("user_id", user.id)
    .eq("description", "almuerzo")
    .single();
  const { data: corrections } = await admin
    .from("corrections")
    .select("field, old_value, new_value")
    .eq("transaction_id", lunch.id);

  const fallos = [];
  if (Number(lunch.amount) !== 15) fallos.push(`el almuerzo vale ${lunch.amount}, no 15`);
  if (!corrections.some((c) => c.field === "amount" && c.new_value === "15")) {
    fallos.push("la edición no dejó su corrección de monto");
  }
  if (user.default_currency !== "VES") {
    fallos.push(`la moneda por defecto es ${user.default_currency}, no VES`);
  }
  if (fallos.length)
    throw new Error(`La base no quedó como se esperaba:\n- ${fallos.join("\n- ")}`);
  console.log("La base quedó bien: monto editado, corrección guardada y moneda por defecto en Bs.");
}

async function borrar() {
  let datos;
  try {
    datos = leer();
  } catch {
    return; // No hay nada que borrar.
  }
  await admin.from("users").delete().eq("telegram_id", datos.telegramId);
  await admin.auth.admin.deleteUser(datos.authUserId);
  rmSync(file, { force: true });
  console.log(`Borrado ${datos.email}`);
}

const comandos = { crear, verificar, borrar };
const comando = comandos[process.argv[2]];
if (!comando) throw new Error("Uso: node e2e/datos.mjs crear | verificar | borrar");
try {
  await comando();
} catch (error) {
  // Sin dejar escapar la excepción: en Windows, Node 24 aborta con una aserción de libuv
  // (UV_HANDLE_CLOSING) si el proceso muere con conexiones abiertas, y el código sale raro.
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
